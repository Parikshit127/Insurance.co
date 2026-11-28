'use client';

import React, { use, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { PreAuthFormInput, LINES_OF_TREATMENT, CHRONIC_CONDITIONS, ROOM_TYPES } from '@insurance-os/contracts';
import { Button } from '@/components/ui/button';
import { Field, TextInput, MoneyInput, Select, TextArea, Checkbox, FormSection, issuesByPath } from '@/components/shared/form-fields';
import { usePatient } from '@/features/patients/api/use-patients';
import { useRequestPreAuth } from '@/features/preauth/api/use-preauth';
import { FilePicker } from '@/features/documents/components/FilePicker';
import { useUploadQueue } from '@/features/documents/use-upload-queue';
import { LINE_OF_TREATMENT_LABEL, CHRONIC_CONDITION_LABEL, ROOM_TYPE_LABEL, ADMISSION_TYPE_LABEL } from '@/features/preauth/labels';
import { ageFrom } from '@/features/intake/status';
import { formatINR, multiplyMoney, sumMoney } from '@/lib/money';

const COST_HEADS = [
  { key: 'investigations', label: 'Investigations and diagnostics' },
  { key: 'icuCharges', label: 'ICU charges' },
  { key: 'otCharges', label: 'OT charges' },
  { key: 'professionalFees', label: 'Professional fees', hint: 'Surgeon, anaesthetist, consultation' },
  { key: 'medicinesConsumablesImplants', label: 'Medicines, consumables and implants' },
  { key: 'otherExpenses', label: 'Other hospital expenses' },
  { key: 'packageCharges', label: 'All-inclusive package charges', hint: 'If the treatment is billed as a package' },
] as const;

const INITIAL = {
  insuranceId: '',
  doctorName: '', doctorRegistrationNo: '', doctorContact: '',
  presentingComplaints: '', clinicalFindings: '', ailmentDurationDays: '', firstConsultationDate: '', pastHistory: '',
  provisionalDiagnosis: '', icd10Code: '', treatmentDetails: '', surgeryName: '', icd10PcsCode: '',
  injuryCause: '', injuryDate: '', firNumber: '',
  gravida: '', para: '', living: '', abortion: '', expectedDeliveryDate: '',
  admissionAt: '', admissionType: '', ipNumber: '', expectedStayDays: '', icuDays: '0', roomType: '',
  roomRentPerDay: '', investigations: '', icuCharges: '', otCharges: '', professionalFees: '',
  medicinesConsumablesImplants: '', otherExpenses: '', packageCharges: '',
};
const FLAGS = {
  isInjury: false, isRoadAccident: false, reportedToPolice: false, substanceInvolved: false, isMaternity: false,
  patientDeclarationSigned: false, doctorDeclarationSigned: false,
};

export default function NewPreAuthPage({ params }: { params: Promise<{ id: string }> }) {
  const { id: patientId } = use(params);
  const router = useRouter();
  const { data: patient, isLoading, error: loadError } = usePatient(patientId);
  const request = useRequestPreAuth(patientId);
  const queue = useUploadQueue();

  const [v, setV] = useState(INITIAL);
  const [flags, setFlags] = useState(FLAGS);
  const [lines, setLines] = useState<string[]>([]);
  const [chronic, setChronic] = useState<string[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  // Once the case exists, pressing the button again must only retry uploads — never file a second request.
  const [caseId, setCaseId] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const set = (key: keyof typeof INITIAL) => (value: string) => setV((prev) => ({ ...prev, [key]: value }));
  const flag = (key: keyof typeof FLAGS) => (value: boolean) => setFlags((prev) => ({ ...prev, [key]: value }));
  const toggle = (list: string[], setList: (l: string[]) => void, item: string) =>
    setList(list.includes(item) ? list.filter((x) => x !== item) : [...list, item]);

  if (loadError) {
    return (
      <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800">
        Could not load this patient. <Link href="/hospital/patients" className="underline">Back to patients</Link>
      </div>
    );
  }
  if (isLoading || !patient) return <div className="py-16 text-center text-slate-400">Loading…</div>;

  const insuranceId = v.insuranceId || patient.insurance[0]?.id || '';
  const insurance = patient.insurance.find((i) => i.id === insuranceId);
  const stayDays = /^\d+$/.test(v.expectedStayDays) ? Number(v.expectedStayDays) : 0;
  const roomTotal = multiplyMoney(v.roomRentPerDay, stayDays);
  const total = sumMoney([roomTotal, ...COST_HEADS.map((h) => v[h.key])]);
  const busy = request.isPending || queue.uploading;
  const locked = !!caseId;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitError(null);

    let id = caseId;
    if (!id) {
      const parsed = PreAuthFormInput.safeParse({
        ...v,
        ...flags,
        insuranceId,
        admissionAt: v.admissionAt ? new Date(v.admissionAt).toISOString() : '',
        admissionType: v.admissionType || undefined,
        roomType: v.roomType || undefined,
        lineOfTreatment: lines,
        chronicConditions: chronic,
        costs: {
          roomRentPerDay: v.roomRentPerDay, investigations: v.investigations, icuCharges: v.icuCharges, otCharges: v.otCharges,
          professionalFees: v.professionalFees, medicinesConsumablesImplants: v.medicinesConsumablesImplants,
          otherExpenses: v.otherExpenses, packageCharges: v.packageCharges,
        },
      });
      if (!parsed.success) {
        setErrors(issuesByPath(parsed.error.issues));
        setSubmitError('Some fields need attention — they are marked in the form.');
        return;
      }
      if (total === '0.00') {
        setErrors({ total: 'Enter the expected cost of treatment' });
        setSubmitError('Enter the expected cost of treatment.');
        return;
      }
      setErrors({});
      try {
        const created = await request.mutateAsync(parsed.data);
        id = created.id;
        setCaseId(id);
      } catch (err) {
        setSubmitError(err instanceof Error ? err.message : 'Could not send the request.');
        return;
      }
    }

    const { failed } = await queue.uploadAll(id);
    if (failed === 0) router.push(`/hospital/cases/${id}`);
    else setSubmitError(`The request was sent, but ${failed} document${failed === 1 ? '' : 's'} did not upload. Press the button to try those again.`);
  }

  const req = (key: string, message: string) => (errors[key] ? message : undefined);

  return (
    <form onSubmit={handleSubmit} noValidate className="mx-auto max-w-4xl space-y-5">
      <Link href={`/hospital/patients/${patient.id}`} className="inline-flex items-center gap-1.5 text-sm text-slate-500 hover:text-slate-800">
        <ArrowLeft className="h-4 w-4" /> {patient.fullName}
      </Link>
      <div>
        <h2 className="text-xl font-bold text-slate-900">Request for cashless hospitalisation</h2>
        <p className="text-sm text-slate-500">Pre-authorisation request. Fill it with the treating doctor’s notes in hand.</p>
      </div>

      <fieldset disabled={locked} className="space-y-5 disabled:opacity-70">
        <FormSection number="A" title="Patient and insurance" description="From the patient’s profile. To correct anything here, edit the profile.">
          <dl className="grid grid-cols-2 gap-x-6 gap-y-3 text-sm sm:grid-cols-4">
            <div><dt className="text-xs text-slate-500">Patient</dt><dd className="font-medium text-slate-900">{patient.fullName}</dd></div>
            <div><dt className="text-xs text-slate-500">UHID</dt><dd className="font-mono text-slate-900">{patient.uhid}</dd></div>
            <div><dt className="text-xs text-slate-500">Gender / age</dt><dd className="text-slate-900">{[patient.gender && patient.gender.charAt(0) + patient.gender.slice(1).toLowerCase(), ageFrom(patient.dateOfBirth)].filter(Boolean).join(' · ') || '—'}</dd></div>
            <div><dt className="text-xs text-slate-500">Mobile</dt><dd className="text-slate-900">{patient.phone ?? '—'}</dd></div>
            {insurance ? (
              <>
                <div className="col-span-2"><dt className="text-xs text-slate-500">Insurer / TPA</dt><dd className="font-medium text-slate-900">{insurance.payer.name}</dd></div>
                <div><dt className="text-xs text-slate-500">Policy number</dt><dd className="font-mono text-slate-900">{insurance.policyNumber}</dd></div>
                <div><dt className="text-xs text-slate-500">Member / card ID</dt><dd className="font-mono text-slate-900">{insurance.memberId}</dd></div>
              </>
            ) : (
              <div className="col-span-4 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-red-800">
                This patient has no insurance on file, so a pre-auth cannot be raised.
              </div>
            )}
          </dl>
          {patient.insurance.length > 1 && (
            <Field label="Raise this request under" htmlFor="insuranceId" className="mt-4 max-w-md">
              <Select id="insuranceId" value={insuranceId} onValue={set('insuranceId')}>
                {patient.insurance.map((i) => <option key={i.id} value={i.id}>{i.payer.name} — {i.policyNumber}</option>)}
              </Select>
            </Field>
          )}
        </FormSection>

        <FormSection number="B" title="Treating doctor">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <Field label="Doctor’s name" htmlFor="doctorName" error={req('doctorName', 'Enter the treating doctor’s name')}>
              <TextInput id="doctorName" value={v.doctorName} onValue={set('doctorName')} error={errors.doctorName} />
            </Field>
            <Field label="Registration number" htmlFor="doctorRegistrationNo" optional>
              <TextInput id="doctorRegistrationNo" value={v.doctorRegistrationNo} onValue={set('doctorRegistrationNo')} />
            </Field>
            <Field label="Contact number" htmlFor="doctorContact" optional>
              <TextInput id="doctorContact" type="tel" inputMode="tel" value={v.doctorContact} onValue={set('doctorContact')} />
            </Field>
          </div>
        </FormSection>

        <FormSection number="C" title="Illness and proposed treatment" description="As recorded by the treating doctor.">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="Nature of illness / presenting complaints" htmlFor="presentingComplaints" error={req('presentingComplaints', 'Describe the complaints')} className="sm:col-span-2">
              <TextArea id="presentingComplaints" value={v.presentingComplaints} onValue={set('presentingComplaints')} error={errors.presentingComplaints} />
            </Field>
            <Field label="Relevant clinical findings" htmlFor="clinicalFindings" className="sm:col-span-2" optional>
              <TextArea id="clinicalFindings" value={v.clinicalFindings} onValue={set('clinicalFindings')} />
            </Field>
            <Field label="Duration of present ailment (days)" htmlFor="ailmentDurationDays" error={req('ailmentDurationDays', 'Enter a whole number of days')} optional>
              <TextInput id="ailmentDurationDays" inputMode="numeric" value={v.ailmentDurationDays} onValue={set('ailmentDurationDays')} error={errors.ailmentDurationDays} />
            </Field>
            <Field label="Date of first consultation" htmlFor="firstConsultationDate" optional>
              <TextInput id="firstConsultationDate" type="date" value={v.firstConsultationDate} onValue={set('firstConsultationDate')} />
            </Field>
            <Field label="Past history of present ailment" htmlFor="pastHistory" className="sm:col-span-2" optional>
              <TextArea id="pastHistory" rows={2} value={v.pastHistory} onValue={set('pastHistory')} />
            </Field>
            <Field label="Provisional diagnosis" htmlFor="provisionalDiagnosis" error={req('provisionalDiagnosis', 'Enter the provisional diagnosis')}>
              <TextInput id="provisionalDiagnosis" value={v.provisionalDiagnosis} onValue={set('provisionalDiagnosis')} error={errors.provisionalDiagnosis} />
            </Field>
            <Field label="ICD-10 code" htmlFor="icd10Code" optional>
              <TextInput id="icd10Code" value={v.icd10Code} onValue={set('icd10Code')} />
            </Field>
          </div>

          <div className="mt-5">
            <div className="text-sm font-medium text-slate-700">Proposed line of treatment</div>
            <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-3">
              {LINES_OF_TREATMENT.map((l) => (
                <Checkbox key={l} id={`line-${l}`} label={LINE_OF_TREATMENT_LABEL[l]} checked={lines.includes(l)} onChange={() => toggle(lines, setLines, l)} />
              ))}
            </div>
            {errors.lineOfTreatment && <p className="mt-1 text-xs text-red-700">Choose at least one line of treatment.</p>}
          </div>

          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
            {lines.includes('SURGICAL') && (
              <>
                <Field label="Name of surgery" htmlFor="surgeryName" error={req('surgeryName', 'Name the surgery')}>
                  <TextInput id="surgeryName" value={v.surgeryName} onValue={set('surgeryName')} error={errors.surgeryName} />
                </Field>
                <Field label="ICD-10-PCS code" htmlFor="icd10PcsCode" optional>
                  <TextInput id="icd10PcsCode" value={v.icd10PcsCode} onValue={set('icd10PcsCode')} />
                </Field>
              </>
            )}
            <Field label="Investigation / medical management details" htmlFor="treatmentDetails" className="sm:col-span-2" optional>
              <TextArea id="treatmentDetails" rows={2} value={v.treatmentDetails} onValue={set('treatmentDetails')} />
            </Field>
          </div>

          <div className="mt-5 space-y-3 border-t border-slate-100 pt-4">
            <Checkbox id="isInjury" label="This admission is because of an injury or accident" checked={flags.isInjury} onChange={flag('isInjury')} />
            {flags.isInjury && (
              <div className="ml-6 grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Field label="How did the injury occur?" htmlFor="injuryCause" error={req('injuryCause', 'Say how the injury occurred')} className="sm:col-span-2">
                  <TextInput id="injuryCause" value={v.injuryCause} onValue={set('injuryCause')} error={errors.injuryCause} />
                </Field>
                <Field label="Date of injury" htmlFor="injuryDate" optional>
                  <TextInput id="injuryDate" type="date" value={v.injuryDate} onValue={set('injuryDate')} />
                </Field>
                <div className="space-y-2 self-end">
                  <Checkbox id="isRoadAccident" label="Road traffic accident" checked={flags.isRoadAccident} onChange={flag('isRoadAccident')} />
                  <Checkbox id="substanceInvolved" label="Alcohol or substance involved" checked={flags.substanceInvolved} onChange={flag('substanceInvolved')} />
                  <Checkbox id="reportedToPolice" label="Reported to police" checked={flags.reportedToPolice} onChange={flag('reportedToPolice')} />
                </div>
                {flags.reportedToPolice && (
                  <Field label="FIR number" htmlFor="firNumber" error={req('firNumber', 'Enter the FIR number')}>
                    <TextInput id="firNumber" value={v.firNumber} onValue={set('firNumber')} error={errors.firNumber} />
                  </Field>
                )}
              </div>
            )}

            <Checkbox id="isMaternity" label="This is a maternity admission" checked={flags.isMaternity} onChange={flag('isMaternity')} />
            {flags.isMaternity && (
              <div className="ml-6 grid grid-cols-2 gap-4 sm:grid-cols-5">
                {(['gravida', 'para', 'living', 'abortion'] as const).map((k) => (
                  <Field key={k} label={k.charAt(0).toUpperCase() + k.slice(1)} htmlFor={k} optional>
                    <TextInput id={k} inputMode="numeric" value={v[k]} onValue={set(k)} error={errors[k]} />
                  </Field>
                ))}
                <Field label="Expected delivery" htmlFor="expectedDeliveryDate" optional>
                  <TextInput id="expectedDeliveryDate" type="date" value={v.expectedDeliveryDate} onValue={set('expectedDeliveryDate')} />
                </Field>
              </div>
            )}
          </div>
        </FormSection>

        <FormSection number="D" title="Admission">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <Field label="Date and time of admission" htmlFor="admissionAt" error={req('admissionAt', 'Enter the admission date and time')}>
              <TextInput id="admissionAt" type="datetime-local" value={v.admissionAt} onValue={set('admissionAt')} error={errors.admissionAt} />
            </Field>
            <Field label="Type of admission" htmlFor="admissionType" error={req('admissionType', 'Select the type')}>
              <Select id="admissionType" value={v.admissionType} onValue={set('admissionType')} error={errors.admissionType}>
                <option value="">Select</option>
                {Object.entries(ADMISSION_TYPE_LABEL).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
              </Select>
            </Field>
            <Field label="IP number" htmlFor="ipNumber" hint="If already admitted." optional>
              <TextInput id="ipNumber" value={v.ipNumber} onValue={set('ipNumber')} />
            </Field>
            <Field label="Room type" htmlFor="roomType" error={req('roomType', 'Select the room type')}>
              <Select id="roomType" value={v.roomType} onValue={set('roomType')} error={errors.roomType}>
                <option value="">Select</option>
                {ROOM_TYPES.map((r) => <option key={r} value={r}>{ROOM_TYPE_LABEL[r]}</option>)}
              </Select>
            </Field>
            <Field label="Expected days in hospital" htmlFor="expectedStayDays" error={req('expectedStayDays', 'Enter the number of days (at least 1)')}>
              <TextInput id="expectedStayDays" inputMode="numeric" value={v.expectedStayDays} onValue={set('expectedStayDays')} error={errors.expectedStayDays} />
            </Field>
            <Field label="Of which, days in ICU" htmlFor="icuDays" error={errors.icuDays}>
              <TextInput id="icuDays" inputMode="numeric" value={v.icuDays} onValue={set('icuDays')} error={errors.icuDays} />
            </Field>
          </div>

          <div className="mt-5">
            <div className="text-sm font-medium text-slate-700">Does the patient have any of these? <span className="font-normal text-slate-400">Tick all that apply</span></div>
            <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-3">
              {CHRONIC_CONDITIONS.map((c) => (
                <Checkbox key={c} id={`chronic-${c}`} label={CHRONIC_CONDITION_LABEL[c]} checked={chronic.includes(c)} onChange={() => toggle(chronic, setChronic, c)} />
              ))}
            </div>
          </div>
        </FormSection>

        <FormSection number="E" title="Estimated cost of treatment" description="Enter only the heads that apply. The total is worked out for you.">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field
              label="Room rent per day"
              htmlFor="roomRentPerDay"
              hint={stayDays > 0 ? `× ${stayDays} day${stayDays === 1 ? '' : 's'} = ${formatINR(roomTotal)}` : 'Including nursing and service charges. Enter the expected days above.'}
              error={req('costs.roomRentPerDay', 'Enter an amount like 4500')}
            >
              <MoneyInput id="roomRentPerDay" value={v.roomRentPerDay} onValue={set('roomRentPerDay')} error={errors['costs.roomRentPerDay']} />
            </Field>
            {COST_HEADS.map((h) => (
              <Field key={h.key} label={h.label} htmlFor={h.key} hint={'hint' in h ? h.hint : undefined} error={req(`costs.${h.key}`, 'Enter an amount like 12000')}>
                <MoneyInput id={h.key} value={v[h.key]} onValue={set(h.key)} error={errors[`costs.${h.key}`]} />
              </Field>
            ))}
          </div>
          <div className={`mt-5 flex items-center justify-between rounded-lg px-4 py-3 ${errors.total ? 'bg-red-50' : 'bg-slate-50'}`}>
            <span className="text-sm font-semibold text-slate-900">Total expected cost</span>
            <span className="font-mono text-lg font-semibold text-slate-900">{formatINR(total)}</span>
          </div>
        </FormSection>

        <FormSection number="F" title="Declarations" description="Confirm the signed paper declarations are on file at the hospital.">
          <div className="space-y-3">
            <Checkbox
              id="patientDeclarationSigned"
              checked={flags.patientDeclarationSigned}
              onChange={flag('patientDeclarationSigned')}
              error={req('patientDeclarationSigned', 'The patient or attendant must sign the declaration')}
              label="The patient or an attendant has signed the declaration and consented to their medical records being shared with the insurer."
            />
            <Checkbox
              id="doctorDeclarationSigned"
              checked={flags.doctorDeclarationSigned}
              onChange={flag('doctorDeclarationSigned')}
              error={req('doctorDeclarationSigned', 'The treating doctor must sign the declaration')}
              label="The treating doctor has signed, and the hospital seal is on the form."
            />
          </div>
        </FormSection>
      </fieldset>

      <FormSection number="G" title="Supporting documents" description="Insurance card, ID proof, doctor’s notes, investigation reports. You can add more later from the case.">
        <FilePicker
          kind="PREAUTH"
          types={['INSURANCE_CARD', 'ID_PROOF', 'CLINICAL_NOTE', 'INVESTIGATION_REPORT', 'ESTIMATE', 'PREAUTH_FORM', 'OTHER']}
          files={queue.files} onChange={queue.setFiles} disabled={busy} />
      </FormSection>

      {submitError && <p className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">{submitError}</p>}

      <div className="sticky bottom-0 -mx-6 flex items-center justify-between gap-3 border-t border-slate-200 bg-white px-6 py-3">
        <div className="text-sm text-slate-600">
          Total requested <span className="ml-1 font-mono font-semibold text-slate-900">{formatINR(total)}</span>
        </div>
        <div className="flex gap-2">
          <Link href={`/hospital/patients/${patient.id}`}><Button type="button" variant="outline" disabled={busy}>Cancel</Button></Link>
          <Button type="submit" disabled={busy || !insurance}>
            {request.isPending ? 'Sending…' : queue.uploading ? 'Uploading documents…' : locked ? 'Retry failed uploads' : 'Send pre-auth to claims team'}
          </Button>
        </div>
      </div>
    </form>
  );
}
