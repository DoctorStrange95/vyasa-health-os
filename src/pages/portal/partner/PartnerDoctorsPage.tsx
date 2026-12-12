import { usePartner } from '@/lib/partnerContext';
import { DoctorRequests } from '@/components/partners/DoctorRequests';

/** Doctors this pharmacy / lab works with: requests to accept, the doctors linked, and finding more. */
export default function PartnerDoctorsPage() {
  const { lab, staff } = usePartner();
  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-extrabold text-slate-900">Doctors</h1>
        <p className="text-sm text-slate-500">Doctors who send you {lab ? 'test orders' : 'prescriptions'} for their patients — with each patient's agreement. Accept their requests, or find doctors near you and ask to work together.</p>
      </div>
      <DoctorRequests lab={lab} openFind={!staff} staff={staff} />
    </div>
  );
}
