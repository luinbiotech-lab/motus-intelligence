/**
 * One label per Korean stock figure: what it is and when it was read (Luin DISAGREE 2026-12-04 on 8fa0128).
 * The article, its chart caption, the daily report post and the PDF all print the same label for the same row, and no
 * row borrows another row's time. A row without its own observation time says so; the publication time never stands in.
 */
export const UNKNOWN_BASIS='넥스트레이드 포함 시세, 관측 시각 미확인';
export interface BasisRow {basis?:string;observedAt?:string;source?:string}
export function basisLabel(row:BasisRow):string {
  if(row.basis==='KRX_REGULAR_CLOSE')return '15시 30분 정규장 종가';
  const hm=row.observedAt?.match(/T(\d{2}):(\d{2})/);
  return hm?`넥스트레이드 포함 ${Number(hm[1])}시 ${Number(hm[2])}분 시세`:UNKNOWN_BASIS;
}
/** The label when every row shares it, else null (then each row carries its own). */
export function sharedBasis(rows:BasisRow[]):string|null {
  const labels=[...new Set(rows.map(basisLabel))];
  return labels.length===1?labels[0]!:null;
}
/** Distinct sources, for a caption or a table note. */
export function basisSources(rows:BasisRow[]):string {
  return [...new Set(rows.map(row=>row.source).filter((value):value is string=>Boolean(value)))].join(', ');
}
