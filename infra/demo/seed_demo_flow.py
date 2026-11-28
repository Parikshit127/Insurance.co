#!/usr/bin/env python3
"""Fills a freshly seeded local stack with believable cases at every stage.

Everything goes through the public API as the real users would — the hospital
coordinator registers patients and files requests, our ops user sends, decides
and settles — so the data it leaves behind is exactly what the screens produce,
and running it doubles as an end-to-end check of the whole flow.

    make seed && python3 infra/demo/seed_demo_flow.py

All people, hospitals and insurers are fictional.
"""
import json
import sys
import urllib.error
import urllib.request
import uuid

API = "http://localhost:3000"
PASSWORD = "Passw0rd!"
PDF = (b"%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n"
       b"3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 200]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n")


def call(method, path, token=None, body=None):
    headers = {"content-type": "application/json", "idempotency-key": str(uuid.uuid4())}
    if token:
        headers["authorization"] = f"Bearer {token}"
    req = urllib.request.Request(API + path, method=method, headers=headers,
                                 data=json.dumps(body).encode() if body is not None else None)
    try:
        with urllib.request.urlopen(req) as res:
            return json.loads(res.read() or b"null")
    except urllib.error.HTTPError as e:
        sys.exit(f"FAILED {method} {path}: {e.code} {e.read().decode()[:400]}")


def login(email):
    return call("POST", "/v1/auth/login", body={"email": email, "password": PASSWORD})["token"]


def upload(token, case_id, doc_type):
    p = call("POST", "/v1/documents/presign", token, {
        "caseId": case_id, "type": doc_type, "filename": f"{doc_type.lower()}.pdf",
        "mimeType": "application/pdf", "sizeBytes": len(PDF)})
    put = urllib.request.Request(p["uploadUrl"], method="PUT", data=PDF, headers={"content-type": "application/pdf"})
    urllib.request.urlopen(put).close()
    return call("POST", f"/v1/documents/{p['documentId']}/complete", token, {})["id"]


def register(token, payer, name, gender, dob, phone, policy, member, sum_insured, corporate=None):
    return call("POST", "/v1/patients", token, {
        "fullName": name, "gender": gender, "dateOfBirth": dob, "phone": phone,
        "insurance": {"payerId": payer, "policyNumber": policy, "memberId": member, "relationship": "SELF",
                      "sumInsured": sum_insured, "corporateName": corporate or ""}})


def preauth(token, patient, **f):
    costs = {k: "" for k in ("roomRentPerDay", "investigations", "icuCharges", "otCharges", "professionalFees",
                             "medicinesConsumablesImplants", "otherExpenses", "packageCharges")}
    costs.update(f.pop("costs"))
    form = {
        "insuranceId": patient["insurance"][0]["id"], "doctorRegistrationNo": "MMC-2011-04582",
        "admissionType": "PLANNED", "chronicConditions": [], "icuDays": 0, "roomType": "SEMI_PRIVATE",
        "lineOfTreatment": ["SURGICAL"], "costs": costs,
        "patientDeclarationSigned": True, "doctorDeclarationSigned": True, **f}
    case = call("POST", f"/v1/patients/{patient['id']}/preauth-requests", token, form)
    for doc in ("INSURANCE_CARD", "ID_PROOF", "CLINICAL_NOTE"):
        upload(token, case["id"], doc)
    return case


def preauth_id(token, case):
    return call("GET", f"/v1/cases/{case['id']}/preauth/detail", token)[0]["id"]


def send_to_insurer(ops, case, ref):
    call("POST", f"/v1/cases/{case['id']}/preauth/{preauth_id(ops, case)}/mark-submitted", ops,
         {"channel": "MANUAL", "payerReferenceNo": ref})


def decide(ops, case, decision, amount=None, remarks=None):
    call("POST", f"/v1/cases/{case['id']}/preauth/{preauth_id(ops, case)}/response", ops,
         {"decision": decision, "approvedAmount": amount or "", "remarks": remarks or ""})


def discharge_papers(token, case, on, bill, note=""):
    for doc in ("DISCHARGE_SUMMARY", "FINAL_BILL"):
        upload(token, case["id"], doc)
    call("POST", f"/v1/cases/{case['id']}/discharge/papers", token, {"dischargedOn": on, "finalBillAmount": bill, "note": note})


def main():
    hosp = login("coordinator@meridian.demo")
    ops = login("ops@claimdesk.demo")
    payers = {p["code"]: p["id"] for p in call("GET", "/v1/payers", hosp)}
    medi, north, unity, star = payers["MEDISURE_TPA"], payers["NORTHSTAR"], payers["UNITYCARE_TPA"], payers["STARHEALTH"]

    # 1 · Paid in full after a query and a partial pre-auth approval.
    p = register(hosp, medi, "Anita Joshi", "FEMALE", "1968-04-12", "9811122233", "MS/2026/778812", "MS-778812-01", "500000")
    c = preauth(hosp, p, doctorName="Dr. S. Kelkar", presentingComplaints="Severe right knee pain, difficulty walking for 2 years",
                clinicalFindings="Grade IV osteoarthritis right knee, varus deformity", ailmentDurationDays=730,
                provisionalDiagnosis="Primary osteoarthritis, right knee", icd10Code="M17.11",
                surgeryName="Total knee replacement, right", admissionAt="2026-11-18T09:00:00+05:30",
                chronicConditions=["HYPERTENSION", "OSTEOARTHRITIS"], expectedStayDays=5,
                costs={"roomRentPerDay": "4500", "investigations": "12000", "otCharges": "35000", "professionalFees": "60000",
                       "medicinesConsumablesImplants": "95000", "otherExpenses": "5500"})
    send_to_insurer(ops, c, "MS-CL-99812")
    q = call("POST", f"/v1/cases/{c['id']}/queries", ops, {"category": "DOCUMENT_REQUEST", "fromPayer": True, "dueInHours": 4,
             "askText": "Please share the X-ray report of the right knee (AP and lateral views)."})
    xray = upload(hosp, c["id"], "INVESTIGATION_REPORT")
    call("POST", f"/v1/queries/{q['id']}/responses", hosp, {"bodyText": "X-ray report attached.", "documentIds": [xray]})
    call("POST", f"/v1/queries/{q['id']}/close", ops, {})
    decide(ops, c, "PARTIALLY_APPROVED", "205000", "Implant capped at policy sub-limit")
    discharge_papers(hosp, c, "2026-11-23", "231400.00", "Discharged in stable condition")
    call("POST", f"/v1/cases/{c['id']}/discharge/final-authorisation", ops,
         {"decision": "PARTIALLY_APPROVED", "authorisedAmount": "212000", "remarks": "Non-payable consumables deducted"})
    call("POST", f"/v1/cases/{c['id']}/claim/mark-submitted", ops, {"claimedAmount": "212000", "payerClaimNo": "MS-CLM-441207"})
    call("POST", f"/v1/cases/{c['id']}/claim/decision", ops, {"decision": "APPROVED", "approvedAmount": "212000"})
    call("POST", f"/v1/cases/{c['id']}/payments", ops, {"amount": "212000", "utr": "HDFCN26331004417", "paidOn": "2026-11-27"})

    # 2 · Pre-auth approved, patient admitted — the desk's next job is the discharge papers.
    p = register(hosp, north, "Rakesh Verma", "MALE", "1959-09-03", "9822045510", "NS-HL-2026-10447", "NS10447-A", "1000000", "Verma Textiles Pvt Ltd")
    c = preauth(hosp, p, doctorName="Dr. R. Mehta", presentingComplaints="Chest pain on exertion for 3 weeks",
                clinicalFindings="Angiography: triple vessel disease, LVEF 45%", ailmentDurationDays=21,
                provisionalDiagnosis="Triple vessel coronary artery disease", icd10Code="I25.10",
                surgeryName="Coronary artery bypass grafting", admissionAt="2026-11-26T08:30:00+05:30",
                chronicConditions=["DIABETES", "HEART_DISEASE"], expectedStayDays=8, icuDays=3, roomType="PRIVATE",
                costs={"roomRentPerDay": "6500", "icuCharges": "45000", "otCharges": "80000", "professionalFees": "120000",
                       "medicinesConsumablesImplants": "60000"})
    send_to_insurer(ops, c, "NS-PA-2026-88310")
    decide(ops, c, "APPROVED", c["estimatedAmount"])

    # 3 · With the insurer, who has asked a question the hospital has not answered yet.
    p = register(hosp, unity, "Meena Iyer", "FEMALE", "1954-01-27", "9890011872", "UC/RET/55120", "UC55120-02", "300000")
    c = preauth(hosp, p, doctorName="Dr. A. Deshpande", presentingComplaints="Progressive blurring of vision in the left eye for 8 months",
                clinicalFindings="Nuclear sclerosis grade III, left eye; BCVA 6/36", ailmentDurationDays=240,
                provisionalDiagnosis="Senile nuclear cataract, left eye", icd10Code="H25.12",
                surgeryName="Phacoemulsification with IOL implantation, left eye", admissionAt="2026-11-29T07:30:00+05:30",
                admissionType="DAY_CARE", roomType="DAY_CARE", chronicConditions=["DIABETES"], expectedStayDays=1,
                costs={"packageCharges": "42000"})
    send_to_insurer(ops, c, "UC-AL-703318")
    call("POST", f"/v1/cases/{c['id']}/queries", ops, {"category": "CLINICAL_JUSTIFICATION", "fromPayer": True, "dueInHours": 3,
         "askText": "Please confirm the type and make of the intraocular lens proposed, and whether it is a monofocal lens."})

    # 4 · Just filed — waiting for us to review and send.
    p = register(hosp, star, "Suresh Nair", "MALE", "1991-06-15", "9765500321", "SA-2026-019934", "SA019934-01", "500000")
    preauth(hosp, p, doctorName="Dr. P. Gokhale", presentingComplaints="Right lower abdominal pain with fever and vomiting since last night",
            clinicalFindings="Tenderness at McBurney's point; USG suggestive of acute appendicitis", ailmentDurationDays=1,
            provisionalDiagnosis="Acute appendicitis", icd10Code="K35.80", surgeryName="Laparoscopic appendectomy",
            admissionAt="2026-11-28T06:15:00+05:30", admissionType="EMERGENCY", expectedStayDays=3,
            costs={"roomRentPerDay": "4000", "investigations": "9000", "otCharges": "25000", "professionalFees": "40000",
                   "medicinesConsumablesImplants": "18000"})

    # 5 · Discharge papers sent; the insurer's final approval is awaited and the patient is waiting to leave.
    p = register(hosp, medi, "Farida Sheikh", "FEMALE", "1996-11-02", "9028877665", "MS/2026/801145", "MS-801145-02", "400000")
    c = preauth(hosp, p, doctorName="Dr. N. Kulkarni", presentingComplaints="Term pregnancy, previous caesarean section, in early labour",
                provisionalDiagnosis="Term pregnancy with previous LSCS", icd10Code="O34.21",
                surgeryName="Lower segment caesarean section", admissionAt="2026-11-25T22:10:00+05:30", admissionType="EMERGENCY",
                isMaternity=True, gravida=2, para=1, living=1, abortion=0, expectedDeliveryDate="2026-11-27", expectedStayDays=4,
                costs={"packageCharges": "78000"})
    send_to_insurer(ops, c, "MS-CL-100287")
    decide(ops, c, "APPROVED", "78000.00")
    discharge_papers(hosp, c, "2026-11-28", "84250.00", "Mother and baby fit for discharge")

    # 6 · Discharged; the claim is with the insurer.
    p = register(hosp, north, "Vijay Rao", "MALE", "1983-03-19", "9850123488", "NS-HL-2026-22871", "NS22871-A", "750000")
    c = preauth(hosp, p, doctorName="Dr. S. Kelkar", presentingComplaints="Pain and deformity of the right forearm after a fall from a two-wheeler",
                clinicalFindings="Closed fracture of both bones, right forearm", ailmentDurationDays=0,
                provisionalDiagnosis="Fracture of shafts of radius and ulna, right", icd10Code="S52.201A",
                surgeryName="Open reduction and internal fixation with plating", admissionAt="2026-11-20T19:40:00+05:30",
                admissionType="EMERGENCY", isInjury=True, injuryCause="Skidded on a wet road while riding a two-wheeler",
                injuryDate="2026-11-20", isRoadAccident=True, expectedStayDays=3,
                costs={"roomRentPerDay": "4000", "investigations": "8000", "otCharges": "30000", "professionalFees": "45000",
                       "medicinesConsumablesImplants": "52000"})
    send_to_insurer(ops, c, "NS-PA-2026-87102")
    decide(ops, c, "APPROVED", c["estimatedAmount"])
    discharge_papers(hosp, c, "2026-11-23", "151300.00")
    call("POST", f"/v1/cases/{c['id']}/discharge/final-authorisation", ops, {"decision": "APPROVED", "authorisedAmount": "147000"})
    call("POST", f"/v1/cases/{c['id']}/claim/mark-submitted", ops, {"claimedAmount": "147000", "payerClaimNo": "NS-CLM-2026-51190"})

    # 7 · Pre-auth rejected.
    p = register(hosp, unity, "Lata Kulkarni", "FEMALE", "1972-08-30", "9923004417", "UC/RET/61877", "UC61877-01", "200000")
    c = preauth(hosp, p, doctorName="Dr. M. Bhave", presentingComplaints="Excess abdominal skin and fat following significant weight loss",
                provisionalDiagnosis="Abdominal panniculus", surgeryName="Abdominoplasty", admissionAt="2026-11-24T10:00:00+05:30",
                expectedStayDays=3, costs={"packageCharges": "165000"})
    send_to_insurer(ops, c, "UC-AL-702954")
    decide(ops, c, "REJECTED", remarks="Cosmetic procedure — excluded under policy clause 4.8")

    # 8 · A claim raised directly, with no pre-auth; approved, payment awaited.
    p = register(hosp, star, "Deepak Shah", "MALE", "1977-12-08", "9819900456", "SA-2026-007718", "SA007718-01", "500000")
    c = call("POST", f"/v1/patients/{p['id']}/claim-cases", hosp, {"insuranceId": p["insurance"][0]["id"], "mode": "REIMBURSEMENT"})
    discharge_papers(hosp, c, "2026-11-19", "38600.00", "Dengue fever, admitted as an emergency; cashless could not be arranged in time")
    call("POST", f"/v1/cases/{c['id']}/claim/mark-submitted", ops, {"claimedAmount": "38600", "payerClaimNo": "SA-RC-2026-30412"})
    call("POST", f"/v1/cases/{c['id']}/claim/decision", ops, {"decision": "PARTIALLY_APPROVED", "approvedAmount": "35100",
         "remarks": "Registration and file charges not payable"})

    # A second hospital, so the ops queue is visibly multi-hospital.
    hosp2 = login("coordinator@sahyadri.demo")
    p = register(hosp2, medi, "Sunita Deshmukh", "FEMALE", "1965-05-21", "9890765012", "MS/2026/790031", "MS-790031-01", "300000")
    preauth(hosp2, p, doctorName="Dr. V. Pawar", presentingComplaints="Recurrent upper abdominal pain after meals for 4 months",
            clinicalFindings="USG: multiple gall bladder calculi", ailmentDurationDays=120,
            provisionalDiagnosis="Cholelithiasis with chronic cholecystitis", icd10Code="K80.10",
            surgeryName="Laparoscopic cholecystectomy", admissionAt="2026-11-29T08:00:00+05:30", expectedStayDays=2,
            costs={"packageCharges": "68000"})

    s = call("GET", "/v1/cases/summary", hosp)
    print("Meridian:", s["totals"])
    print("          ", {x["stage"]: x["count"] for x in s["byStage"]})
    print("           open queries:", s["openQueries"], "· awaiting discharge papers:", len(s["awaitingDischarge"]))


if __name__ == "__main__":
    main()
