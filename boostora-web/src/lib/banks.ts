/**
 * Legacy display list retained for older screens. Stage 4 bank-account creation uses the live Korapay bank directory and server-side account resolution.
 */
export const BANKS: { code: string; name: string }[] = [
  { code: "044", name: "Access Bank" }, { code: "063", name: "Access Bank (Diamond)" }, { code: "050", name: "Ecobank Nigeria" },
  { code: "070", name: "Fidelity Bank" }, { code: "011", name: "First Bank of Nigeria" }, { code: "214", name: "First City Monument Bank (FCMB)" },
  { code: "058", name: "Guaranty Trust Bank (GTBank)" }, { code: "030", name: "Heritage Bank" }, { code: "50211", name: "Kuda Bank" },
  { code: "50515", name: "Moniepoint MFB" }, { code: "999992", name: "OPay" }, { code: "999991", name: "PalmPay" },
  { code: "076", name: "Polaris Bank" }, { code: "221", name: "Stanbic IBTC Bank" }, { code: "068", name: "Standard Chartered Bank" },
  { code: "232", name: "Sterling Bank" }, { code: "032", name: "Union Bank of Nigeria" }, { code: "033", name: "United Bank for Africa (UBA)" },
  { code: "215", name: "Unity Bank" }, { code: "035", name: "Wema Bank" }, { code: "057", name: "Zenith Bank" },
];
export const bankByCode = (code: string) => BANKS.find(b => b.code === code);
