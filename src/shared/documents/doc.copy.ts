// Strings printed on every A4 document (prototype design/full-ui/docs.js `docHTML`).
export const DOC_COPY = {
  tel: (phone: string) => `Tél. ${phone}`,
  mf: (mf: string) => `MF ${mf}`,
  rc: (rc: string) => `RC ${rc}`,
  bank: (bank: string) => `Banque ${bank}`,
  rib: (rib: string) => `RIB ${rib}`,
  logoAlt: (name: string) => `Logo ${name}`,
  stamp: "Cachet et signature de l'entreprise",
  stampAlt: "Cachet",
  page: "Page 1 / 1",
} as const;
