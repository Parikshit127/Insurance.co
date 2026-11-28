import React from 'react';
import type { PreAuthDetail } from '@insurance-os/contracts';
import { formatINR } from '@/lib/money';
import { formatDateOnly, formatDateTime } from '@/features/intake/status';
import { ADMISSION_TYPE_LABEL, CHRONIC_CONDITION_LABEL, LINE_OF_TREATMENT_LABEL, ROOM_TYPE_LABEL } from '../labels';

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  if (value === null || value === undefined || value === '') return null;
  return (
    <div className="grid grid-cols-3 gap-3 py-1.5 text-sm">
      <dt className="text-slate-500">{label}</dt>
      <dd className="col-span-2 whitespace-pre-wrap text-slate-900">{value}</dd>
    </div>
  );
}

function Block({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <h4 className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">{title}</h4>
      <dl className="divide-y divide-slate-100">{children}</dl>
    </div>
  );
}

/** The request form as it was filed — read-only, used on both the hospital's and our side of the case. */
export function PreAuthFormView({ preAuth }: { preAuth: PreAuthDetail }) {
  const f = preAuth.form;

  return (
    <div className="space-y-5">
      {f && (
        <>
          <Block title="Treating doctor">
            <Row label="Doctor" value={f.doctorName} />
            <Row label="Registration no." value={f.doctorRegistrationNo} />
            <Row label="Contact" value={f.doctorContact} />
          </Block>

          <Block title="Clinical details">
            <Row label="Presenting complaints" value={f.presentingComplaints} />
            <Row label="Clinical findings" value={f.clinicalFindings} />
            <Row label="Duration of ailment" value={f.ailmentDurationDays != null ? `${f.ailmentDurationDays} days` : null} />
            <Row label="First consultation" value={f.firstConsultationDate && formatDateOnly(f.firstConsultationDate)} />
            <Row label="Past history" value={f.pastHistory} />
            <Row label="Provisional diagnosis" value={f.icd10Code ? `${f.provisionalDiagnosis} (ICD-10 ${f.icd10Code})` : f.provisionalDiagnosis} />
            <Row label="Line of treatment" value={f.lineOfTreatment.map((l) => LINE_OF_TREATMENT_LABEL[l] ?? l).join(', ')} />
            <Row label="Surgery" value={f.surgeryName && (f.icd10PcsCode ? `${f.surgeryName} (ICD-10-PCS ${f.icd10PcsCode})` : f.surgeryName)} />
            <Row label="Treatment details" value={f.treatmentDetails} />
            <Row label="Chronic conditions" value={f.chronicConditions.map((c) => CHRONIC_CONDITION_LABEL[c] ?? c).join(', ')} />
          </Block>

          {f.isInjury && (
            <Block title="Injury">
              <Row label="How it occurred" value={f.injuryCause} />
              <Row label="Date of injury" value={f.injuryDate && formatDateOnly(f.injuryDate)} />
              <Row label="Road traffic accident" value={f.isRoadAccident ? 'Yes' : 'No'} />
              <Row label="Reported to police" value={f.reportedToPolice ? `Yes — FIR ${f.firNumber ?? 'number not given'}` : 'No'} />
              <Row label="Alcohol or substance involved" value={f.substanceInvolved ? 'Yes' : 'No'} />
            </Block>
          )}

          {f.isMaternity && (
            <Block title="Maternity">
              <Row label="G / P / L / A" value={[f.gravida, f.para, f.living, f.abortion].map((n) => n ?? '–').join(' / ')} />
              <Row label="Expected delivery" value={f.expectedDeliveryDate && formatDateOnly(f.expectedDeliveryDate)} />
            </Block>
          )}

          <Block title="Admission">
            <Row label="Date and time" value={formatDateTime(f.admissionAt)} />
            <Row label="Type" value={ADMISSION_TYPE_LABEL[f.admissionType] ?? f.admissionType} />
            <Row label="IP number" value={f.ipNumber} />
            <Row label="Room" value={ROOM_TYPE_LABEL[f.roomType] ?? f.roomType} />
            <Row label="Expected stay" value={`${f.expectedStayDays} day${f.expectedStayDays === 1 ? '' : 's'}${f.icuDays ? `, of which ${f.icuDays} in ICU` : ''}`} />
          </Block>
        </>
      )}

      <div>
        <h4 className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">Estimated cost</h4>
        <table className="w-full text-sm">
          <tbody className="divide-y divide-slate-100">
            {preAuth.items.map((item, i) => (
              <tr key={i}>
                <td className="py-1.5 text-slate-700">
                  {item.description}
                  {item.unitRate && <span className="text-slate-400"> · {formatINR(item.unitRate)} × {Number(item.quantity)} days</span>}
                </td>
                <td className="py-1.5 text-right font-mono text-slate-900">{formatINR(item.amount)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="border-t-2 border-slate-200">
              <td className="py-2 font-semibold text-slate-900">Total requested</td>
              <td className="py-2 text-right font-mono font-semibold text-slate-900">{formatINR(preAuth.requestedAmount)}</td>
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
}
