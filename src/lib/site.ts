// Site-wide branding and memorial details. Fill in the placeholders when ready.
export const site = {
  brandName: 'מזמור לשרה',
  honoree: 'שרה בת צבי',
  honoreeFamilyName: 'שרה גייגר',
  // e.g. 'י״ב בתשרי תשפ״ו'. Leave null to hide.
  passingDateHebrew: null as string | null,
  // A few words about Sara, shown on the home page. Leave null to hide.
  about: null as string | null,
  // Path under /public, e.g. '/sara.jpg'. Leave null to show the placeholder frame.
  photo: null as string | null,
  // A contact address for privacy requests, shown on /privacy. Leave null to point people to the family.
  contact: null as string | null,
};

export const honoreeLine = `${site.honoree} ז״ל`;
