import { Link } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { PortalHeader } from './PortalParts';
import { MyOrders } from '@/components/portal/MyOrders';
import { UploadPrescription } from '@/components/portal/UploadPrescription';
import { BookTestsCard } from '@/components/portal/BookTests';

/** All medicine and test orders on the account, for every family member. */
export default function PatientOrdersPage() {
  return (
    <div className="min-h-screen bg-slate-50">
      <PortalHeader subtitle="Patient account" />
      <main className="max-w-4xl mx-auto px-4 py-5 space-y-4">
        <div className="flex items-center gap-3">
          <Link to="/patient" className="p-2 -ml-2 rounded-lg hover:bg-slate-100 text-slate-600" aria-label="Back to home"><ArrowLeft className="w-5 h-5" /></Link>
          <div>
            <h1 className="text-xl font-extrabold text-slate-900">Orders</h1>
            <p className="text-xs text-slate-500">Medicines and tests for everyone on your account</p>
          </div>
        </div>
        <div className="grid sm:grid-cols-2 gap-3">
          <UploadPrescription />
          <BookTestsCard />
        </div>
        <MyOrders />
      </main>
    </div>
  );
}
