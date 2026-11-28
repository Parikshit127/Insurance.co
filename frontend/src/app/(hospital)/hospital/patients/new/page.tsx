'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { RegisterPatientInput } from '@insurance-os/contracts';
import { Button } from '@/components/ui/button';
import { Field, TextInput, MoneyInput, Select, TextArea, FormSection, issuesByPath } from '@/components/shared/form-fields';
import { usePayers } from '@/features/intake/api/use-intake';
import { useRegisterPatient } from '@/features/patients/api/use-patients';
import { RELATIONSHIP_LABEL } from '@/features/preauth/labels';

const EMPTY = {
  fullName: '', gender: '', dateOfBirth: '', phone: '', email: '', address: '', uhid: '',
  payerId: '', policyNumber: '', memberId: '', holderName: '', relationship: 'SELF', employeeId: '', corporateName: '', sumInsured: '',
};

export default function RegisterPatientPage() {
  const router = useRouter();
  const payers = usePayers();
  const register = useRegisterPatient();
  const [v, setV] = useState(EMPTY);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const set = (key: keyof typeof EMPTY) => (value: string) => setV((prev) => ({ ...prev, [key]: value }));

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const parsed = RegisterPatientInput.safeParse({
      fullName: v.fullName, gender: v.gender || undefined, dateOfBirth: v.dateOfBirth, phone: v.phone,
      email: v.email, address: v.address, uhid: v.uhid,
      insurance: {
        payerId: v.payerId, policyNumber: v.policyNumber, memberId: v.memberId, holderName: v.holderName,
        relationship: v.relationship, employeeId: v.employeeId, corporateName: v.corporateName, sumInsured: v.sumInsured,
      },
    });
    if (!parsed.success) {
      setErrors(issuesByPath(parsed.error.issues));
      return;
    }
    setErrors({});
    register.mutate(parsed.data, { onSuccess: (profile) => router.push(`/hospital/patients/${profile.id}`) });
  }

  const hasErrors = Object.keys(errors).length > 0;

  return (
    <form onSubmit={handleSubmit} noValidate className="mx-auto max-w-3xl space-y-5">
      <Link href="/hospital/patients" className="inline-flex items-center gap-1.5 text-sm text-slate-500 hover:text-slate-800">
        <ArrowLeft className="h-4 w-4" /> Patients
      </Link>
      <div>
        <h2 className="text-xl font-bold text-slate-900">Register patient</h2>
        <p className="text-sm text-slate-500">Done once. Every pre-auth and claim for this patient starts from this profile.</p>
      </div>

      <FormSection title="Patient">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Full name" htmlFor="fullName" error={errors.fullName} className="sm:col-span-2">
            <TextInput id="fullName" value={v.fullName} onValue={set('fullName')} error={errors.fullName} autoComplete="off" />
          </Field>
          <Field label="Gender" htmlFor="gender" error={errors.gender && 'Select the gender'}>
            <Select id="gender" value={v.gender} onValue={set('gender')} error={errors.gender}>
              <option value="">Select</option>
              <option value="MALE">Male</option>
              <option value="FEMALE">Female</option>
              <option value="OTHER">Other</option>
            </Select>
          </Field>
          <Field label="Date of birth" htmlFor="dateOfBirth" error={errors.dateOfBirth} optional>
            <TextInput id="dateOfBirth" type="date" value={v.dateOfBirth} onValue={set('dateOfBirth')} error={errors.dateOfBirth} />
          </Field>
          <Field label="Mobile number" htmlFor="phone" error={errors.phone && 'Enter a valid phone number'}>
            <TextInput id="phone" type="tel" inputMode="tel" value={v.phone} onValue={set('phone')} error={errors.phone} />
          </Field>
          <Field label="Email" htmlFor="email" error={errors.email && 'Enter a valid email address'} optional>
            <TextInput id="email" type="email" value={v.email} onValue={set('email')} error={errors.email} />
          </Field>
          <Field label="Hospital patient number (UHID)" htmlFor="uhid" error={errors.uhid} hint="Leave blank and we will assign one." optional>
            <TextInput id="uhid" value={v.uhid} onValue={set('uhid')} error={errors.uhid} autoComplete="off" />
          </Field>
          <Field label="Address" htmlFor="address" error={errors.address} className="sm:col-span-2" optional>
            <TextArea id="address" rows={2} value={v.address} onValue={set('address')} error={errors.address} />
          </Field>
        </div>
      </FormSection>

      <FormSection title="Insurance" description="As printed on the patient’s insurance or TPA card.">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Insurer or TPA" htmlFor="payerId" error={errors['insurance.payerId'] && 'Select the insurer or TPA'} className="sm:col-span-2">
            <Select id="payerId" value={v.payerId} onValue={set('payerId')} error={errors['insurance.payerId']} disabled={payers.isLoading}>
              <option value="">{payers.isLoading ? 'Loading…' : 'Select'}</option>
              {payers.data?.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </Select>
          </Field>
          <Field label="Policy number" htmlFor="policyNumber" error={errors['insurance.policyNumber'] && 'Enter the policy number'}>
            <TextInput id="policyNumber" value={v.policyNumber} onValue={set('policyNumber')} error={errors['insurance.policyNumber']} autoComplete="off" />
          </Field>
          <Field label="Member / card ID" htmlFor="memberId" error={errors['insurance.memberId'] && 'Enter the ID on the card'}>
            <TextInput id="memberId" value={v.memberId} onValue={set('memberId')} error={errors['insurance.memberId']} autoComplete="off" />
          </Field>
          <Field label="Patient’s relationship to policy holder" htmlFor="relationship">
            <Select id="relationship" value={v.relationship} onValue={set('relationship')}>
              {Object.entries(RELATIONSHIP_LABEL).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
            </Select>
          </Field>
          {v.relationship !== 'SELF' && (
            <Field label="Policy holder’s name" htmlFor="holderName" error={errors['insurance.holderName']} optional>
              <TextInput id="holderName" value={v.holderName} onValue={set('holderName')} />
            </Field>
          )}
          <Field label="Sum insured" htmlFor="sumInsured" error={errors['insurance.sumInsured'] && 'Enter an amount like 500000'} optional>
            <MoneyInput id="sumInsured" value={v.sumInsured} onValue={set('sumInsured')} error={errors['insurance.sumInsured']} />
          </Field>
          <Field label="Corporate / employer" htmlFor="corporateName" hint="For group policies." optional>
            <TextInput id="corporateName" value={v.corporateName} onValue={set('corporateName')} />
          </Field>
          <Field label="Employee ID" htmlFor="employeeId" optional>
            <TextInput id="employeeId" value={v.employeeId} onValue={set('employeeId')} />
          </Field>
        </div>
      </FormSection>

      {hasErrors && <p className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">Some fields need attention — they are marked above.</p>}
      {register.isError && (
        <p className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
          {register.error instanceof Error ? register.error.message : 'Could not register the patient.'}
        </p>
      )}

      <div className="flex justify-end gap-2">
        <Link href="/hospital/patients"><Button type="button" variant="outline">Cancel</Button></Link>
        <Button type="submit" disabled={register.isPending}>{register.isPending ? 'Saving…' : 'Save patient'}</Button>
      </div>
    </form>
  );
}
