// סדר המרפאות הקבוע בקובצי הלקוחות החדשים
export const CLINIC_ORDER = ['מודיעין', 'חולון', 'נתניה', 'כפר רות', 'נווה צדק', 'בקעת אונו'];

const normalize = (name) => String(name || '').replace(/[\s"'״׳\-]/g, '').trim();

const rankOf = (name) => {
  const value = normalize(name);
  const index = CLINIC_ORDER.findIndex((clinic) => normalize(clinic) === value);
  return index === -1 ? CLINIC_ORDER.length : index;
};

export const compareClinicsByName = (a, b) =>
  rankOf(a) - rankOf(b) || String(a || '').localeCompare(String(b || ''), 'he');