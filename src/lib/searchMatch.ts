/**
 * Everyday words patients type → words that appear in specialty names.
 * "heart" finds Cardiology, "skin" Dermatology, "child" Paediatrics, and so on.
 */
const ALIASES: [string[], string[]][] = [
  [['heart', 'chest pain', 'bp', 'blood pressure', 'cardiac'], ['cardio']],
  [['skin', 'hair', 'acne', 'rash', 'itch'], ['derma', 'skin']],
  [['child', 'children', 'baby', 'kid', 'infant', 'newborn'], ['paed', 'pedia', 'neonat', 'child']],
  [['bone', 'joint', 'fracture', 'back pain', 'knee', 'spine'], ['ortho', 'spine', 'rheuma']],
  [['eye', 'vision', 'sight'], ['ophthal', 'eye', 'optom']],
  [['ear', 'nose', 'throat', 'ent', 'sinus'], ['ent', 'otorhino', 'oto']],
  [['teeth', 'tooth', 'dental', 'gum'], ['dent', 'oral']],
  [['pregnancy', 'pregnant', 'women', 'period', 'periods', 'gynae', 'gyno'], ['gyn', 'obst']],
  [['kidney', 'urine', 'dialysis'], ['nephro', 'uro']],
  [['stomach', 'gas', 'acidity', 'liver', 'digestion', 'piles'], ['gastro', 'hepato', 'proct']],
  [['diabetes', 'sugar', 'thyroid', 'hormone'], ['endocrin', 'diabet']],
  [['brain', 'nerve', 'headache', 'migraine', 'fits', 'seizure', 'stroke'], ['neuro']],
  [['mind', 'mental', 'depression', 'anxiety', 'stress', 'sleep'], ['psych']],
  [['lung', 'breathing', 'asthma', 'cough', 'tb'], ['pulmo', 'chest', 'respir']],
  [['cancer', 'tumour', 'tumor'], ['onco']],
  [['fever', 'general', 'physician', 'family', 'gp'], ['family', 'internal', 'physician', 'medicine']],
  [['surgery', 'operation'], ['surg']],
  [['allergy'], ['allerg', 'immuno']],
];

/** Does this option match what was typed? Name match, word starts, or everyday words. */
export function optionMatches(option: string, typed: string): boolean {
  const q = typed.trim().toLowerCase();
  if (!q) return true;
  const o = option.toLowerCase();
  const words = o.split(/[^a-z]+/).filter(Boolean);
  // The name itself: a word starting with what was typed ("car" → Cardiology); longer text anywhere.
  if (words.some(x => x.startsWith(q)) || (q.length >= 4 && o.includes(q))) return true;
  // Everyday words: typed is the start of one ("che" → chest pain), or exactly one — "kidney" is not "kid".
  // Hints match the start of a word only — "paed" must not find "Orthopaedics", nor "uro" "Neurology".
  for (const [said, hints] of ALIASES) {
    if (said.some(w => w.startsWith(q) || q === w || q.startsWith(`${w} `)) && hints.some(h => words.some(x => x.startsWith(h)))) return true;
  }
  return false;
}
