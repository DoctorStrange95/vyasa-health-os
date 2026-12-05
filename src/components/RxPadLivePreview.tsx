import { PrintPreview } from '@/components/PrintPreview';

// A sample consultation shown through the real prescription template, so the
// preview in pad settings is exactly what prints.
const SAMPLE_PATIENT = { name: 'Ravi Patel', age: 45, gender: 'M', mrn: 'MRN-SAMPLE' };
const row = (id: string, form: string, drug: string, strength: string, frequency: string, duration: string, instructions: string) =>
  ({ id, form, drug, dose: '1', strength, puffs: '', route: 'Oral', frequency, duration, instructions });
const SAMPLE_DRAFT = {
  chiefComplaint: 'Chest discomfort on exertion for 2 weeks',
  hopi: '',
  diagnosis: 'Stable angina',
  icdCode: 'I20.8',
  secondaryDx: '',
  rxRows: [
    row('1', 'Tab', 'Aspirin', '75 mg', 'OD', '30 days', 'After food'),
    row('2', 'Tab', 'Atorvastatin', '40 mg', 'HS', '30 days', 'At bedtime'),
    row('3', 'Tab', 'Metoprolol', '25 mg', 'BD', '30 days', ''),
  ],
  vitals: { bp: '138/86', hr: '78', temp: '', spo2: '98', weight: '72', height: '', rr: '' },
  investigation: 'Lipid profile, ECG, 2D Echo',
  advice: 'Low-salt diet. Walk 30 minutes daily. Report any chest pain at rest.',
  followUp: '2 weeks',
  referredTo: '',
  allergiesNote: 'No known drug allergy',
  currentMeds: '',
};

interface Props {
  pad: object;
  clinicName?: string;
  clinicAddress?: string;
  clinicPhone?: string;
}

export function RxPadLivePreview({ pad, clinicName, clinicAddress, clinicPhone }: Props) {
  return (
    <div className="origin-top" style={{ zoom: 0.8 }}>
      <PrintPreview embedded patient={SAMPLE_PATIENT} draft={SAMPLE_DRAFT} pad={pad}
        clinicName={clinicName} clinicAddress={clinicAddress} clinicPhone={clinicPhone} onClose={() => {}} />
    </div>
  );
}
