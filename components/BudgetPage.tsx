import React, { useMemo, useState } from 'react';
import { BudgetBundle, HpFormula, ManualEntry, ProductPrice, SalesDailyEntry } from '../types';

// 품목별 예산 묶음 — 한중발주처럼: 예정 예산(가구매 계획) vs 실제 가구매비(매입) vs 업무일지 순익(매출)

const norm = (s: string | undefined | null) =>
  (s || '').normalize('NFC').replace(/[​-‍﻿]/g, '').trim().replace(/\s+/g, ' ');
const won = (n: number) => `${Math.round(n).toLocaleString()}원`;
const man = (n: number) => {
  const v = Math.round(n);
  if (Math.abs(v) < 10000) return `${v.toLocaleString()}원`;
  return `${(Math.round(v / 1000) / 10).toLocaleString()}만`;
};
const dateStr = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const addDays = (s: string, n: number) => { const [y, m, d] = s.split('-').map(Number); return dateStr(new Date(y, m - 1, d + n)); };
const md = (s: string) => `${Number(s.slice(5, 7))}/${Number(s.slice(8, 10))}`;

// 쿠폰 없는 가격 기준 개당 가구매비 (품목 탭 가구매비용계산기와 같은 공식)
export const unitCosts = (pp: ProductPrice, f: HpFormula) => {
  const sell = pp.sellingPriceNoCoupon || pp.priceNoCoupon || pp.sellingPrice || pp.price || 0;
  const sup = pp.supplyPrice || (sell - 1000);
  if (sell <= 0) return { binbak: 0, silbae: 0 };
  return {
    binbak: Math.round(f.extraFee + sell * f.supplyPriceRate + f.baseFee),
    silbae: Math.round(sup + sell * (f.silbaeRate ?? 0.12)),
  };
};

export const bundleEnd = (b: Pick<BudgetBundle, 'startDate' | 'days'>) => addDays(b.startDate, Math.max(1, b.days) - 1);
export const bundleHpPlanned = (b: Pick<BudgetBundle, 'days' | 'binbakPerDay' | 'silbaePerDay' | 'binbakUnit' | 'silbaeUnit'>) =>
  (b.binbakPerDay * b.binbakUnit + b.silbaePerDay * b.silbaeUnit) * b.days;
export const bundlePlanned = (b: Pick<BudgetBundle, 'days' | 'binbakPerDay' | 'silbaePerDay' | 'binbakUnit' | 'silbaeUnit' | 'slotCost'>) =>
  bundleHpPlanned(b) + (b.slotCost || 0);

type Draft = { startDate: string; days: string; binbakPerDay: string; silbaePerDay: string; binbakUnit: string; silbaeUnit: string; slotCost: string; memo: string };

// ===== 예산 묶음 만들기/고치기 창 =====
export const BudgetBundleModal: React.FC<{
  product: ProductPrice | null;          // 새로 만들 때 (품목 탭에서 누른 품목)
  bundle: BudgetBundle | null;           // 고칠 때
  productPrices: ProductPrice[];
  hpFormula: HpFormula;
  onSave: (data: Omit<BudgetBundle, 'id'>) => Promise<void>;
  onClose: () => void;
}> = ({ product, bundle, productPrices, hpFormula, onSave, onClose }) => {
  const [productId, setProductId] = useState(bundle?.productId || product?.id || '');
  const pp = productPrices.find(p => p.id === productId) || null;
  const u = pp ? unitCosts(pp, hpFormula) : { binbak: 0, silbae: 0 };
  const [d, setD] = useState<Draft>(() => bundle ? {
    startDate: bundle.startDate, days: String(bundle.days), binbakPerDay: String(bundle.binbakPerDay), silbaePerDay: String(bundle.silbaePerDay),
    binbakUnit: String(bundle.binbakUnit), silbaeUnit: String(bundle.silbaeUnit), slotCost: bundle.slotCost ? String(bundle.slotCost) : '', memo: bundle.memo || '',
  } : {
    startDate: dateStr(new Date()), days: '14', binbakPerDay: '', silbaePerDay: '', binbakUnit: String(u.binbak || ''), silbaeUnit: String(u.silbae || ''), slotCost: '', memo: '',
  });
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState('');
  const set = (k: keyof Draft) => (e: React.ChangeEvent<HTMLInputElement>) => { setErr(''); setD({ ...d, [k]: e.target.value }); };
  const num = (s: string) => Math.max(0, Math.round(Number(s) || 0));
  const parsed = { days: num(d.days), binbakPerDay: num(d.binbakPerDay), silbaePerDay: num(d.silbaePerDay), binbakUnit: num(d.binbakUnit), silbaeUnit: num(d.silbaeUnit), slotCost: num(d.slotCost) };
  const planned = bundlePlanned(parsed);
  const pickProduct = (id: string) => {
    setProductId(id);
    const p = productPrices.find(x => x.id === id);
    if (p) { const c = unitCosts(p, hpFormula); setD(v => ({ ...v, binbakUnit: String(c.binbak || ''), silbaeUnit: String(c.silbae || '') })); }
  };
  const resetUnits = () => setD({ ...d, binbakUnit: String(u.binbak || ''), silbaeUnit: String(u.silbae || '') });

  const save = async () => {
    if (!pp) return setErr('품목을 고르세요');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d.startDate)) return setErr('시작일을 넣으세요');
    if (parsed.days < 1) return setErr('진행 일수를 넣으세요');
    if (parsed.binbakPerDay + parsed.silbaePerDay < 1) return setErr('1일 가구매 개수를 넣으세요');
    setSaving(true);
    try {
      await onSave({ productId: pp.id, productName: pp.name, startDate: d.startDate, ...parsed, memo: d.memo.trim(), createdAt: bundle?.createdAt || Date.now() });
      onClose();
    } catch (e: any) { setErr(`저장 안 됨: ${e?.message || e}`); setSaving(false); }
  };

  const inputCls = 'w-full px-3 py-2 bg-white border border-gray-200 rounded-xl text-sm font-bold outline-none focus:border-blue-500';
  const sorted = [...productPrices].sort((a, b) => (a.name || '').localeCompare(b.name || '', 'ko'));
  return (
    <div className="fixed inset-0 z-[100] bg-black/40 flex items-center justify-center p-4" onClick={onClose}>
      <div className="bg-white rounded-3xl w-full max-w-sm p-6 space-y-4" onClick={e => e.stopPropagation()}>
        <h3 className="text-lg font-black text-gray-900">{bundle ? '예산 묶음 고치기' : '예산 묶음 만들기'}</h3>
        <div className="space-y-3">
          <div>
            <label className="block text-[11px] font-bold text-gray-400 mb-1">품목</label>
            <select value={productId} onChange={e => pickProduct(e.target.value)} className={inputCls}>
              <option value="">품목 고르기</option>
              {sorted.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-[11px] font-bold text-gray-400 mb-1">시작일</label>
              <input type="date" value={d.startDate} onChange={set('startDate')} className={inputCls} />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-gray-400 mb-1">진행 일수</label>
              <input type="number" min={1} value={d.days} onChange={set('days')} className={inputCls} />
            </div>
          </div>
          <div className="bg-gray-50 rounded-2xl p-3 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-black text-gray-500">1일 가구매</span>
              {pp && (Number(d.binbakUnit) !== u.binbak || Number(d.silbaeUnit) !== u.silbae) && (
                <button onClick={resetUnits} className="text-[10px] font-bold text-blue-500 hover:underline">품목 탭 단가로</button>
              )}
            </div>
            <div className="grid grid-cols-[40px_1fr_1fr] gap-2 items-center">
              <span />
              <span className="text-[10px] font-bold text-gray-400">개수/일</span>
              <span className="text-[10px] font-bold text-gray-400">개당 가구매비</span>
              <span className="text-xs font-black text-gray-700">빈박</span>
              <input type="number" min={0} value={d.binbakPerDay} onChange={set('binbakPerDay')} placeholder="0" className={inputCls} />
              <input type="number" min={0} value={d.binbakUnit} onChange={set('binbakUnit')} className={inputCls} />
              <span className="text-xs font-black text-orange-500">실배</span>
              <input type="number" min={0} value={d.silbaePerDay} onChange={set('silbaePerDay')} placeholder="0" className={inputCls} />
              <input type="number" min={0} value={d.silbaeUnit} onChange={set('silbaeUnit')} className={inputCls} />
            </div>
            <p className="text-[10px] text-gray-400 font-bold">개당 가구매비는 품목 탭 쿠폰 미적용 단가예요. 만든 뒤엔 고정돼요.</p>
            <div className="grid grid-cols-[40px_1fr] gap-2 items-center pt-1">
              <span className="text-xs font-black text-purple-500">슬롯</span>
              <input type="number" min={0} value={d.slotCost} onChange={set('slotCost')} placeholder="기간 전체 슬롯 금액" className={inputCls} />
            </div>
          </div>
          <div>
            <label className="block text-[11px] font-bold text-gray-400 mb-1">메모</label>
            <input value={d.memo} onChange={set('memo')} placeholder="1차 밀어주기" className={inputCls} />
          </div>
        </div>
        <div className="border-t pt-3 space-y-1">
          <div className="text-[11px] text-gray-400 font-bold">
            ({parsed.binbakPerDay}×{parsed.binbakUnit.toLocaleString()} + {parsed.silbaePerDay}×{parsed.silbaeUnit.toLocaleString()}) × {parsed.days}일
            {parsed.slotCost > 0 && <> + 슬롯 {parsed.slotCost.toLocaleString()}</>}
            {parsed.days > 0 && /^\d{4}-\d{2}-\d{2}$/.test(d.startDate) && <> · {md(d.startDate)}~{md(bundleEnd({ startDate: d.startDate, days: parsed.days }))}</>}
          </div>
          <div className="flex justify-between items-baseline">
            <span className="text-sm font-black text-gray-700">
              예정 예산
              <span className="ml-2 text-xs font-bold text-gray-500">
                총 {((parsed.binbakPerDay + parsed.silbaePerDay) * parsed.days).toLocaleString()}개
                <span className="text-gray-400"> (빈박 {(parsed.binbakPerDay * parsed.days).toLocaleString()} · <span className="text-orange-500">실배 {(parsed.silbaePerDay * parsed.days).toLocaleString()}</span>)</span>
              </span>
            </span>
            <span className="text-xl font-black text-blue-600">{won(planned)}</span>
          </div>
        </div>
        {err && <p className="text-xs font-bold text-red-500">{err}</p>}
        <div className="flex gap-2">
          <button onClick={onClose} className="flex-1 py-3 rounded-xl font-bold text-sm bg-gray-100 hover:bg-gray-200 text-gray-600">취소</button>
          <button onClick={save} disabled={saving} className="flex-1 py-3 rounded-xl font-bold text-sm bg-blue-600 hover:bg-blue-700 text-white disabled:opacity-50">{saving ? '저장 중…' : '저장'}</button>
        </div>
      </div>
    </div>
  );
};

// ===== 예산 탭 =====
type DayRow = { date: string; binbak: number; silbae: number; hp: number; slot: number; profit: number | null };

const BudgetPage: React.FC<{
  bundles: BudgetBundle[];
  productPrices: ProductPrice[];
  salesDaily: SalesDailyEntry[];
  manualEntries: ManualEntry[];
  onNew: () => void;
  onEdit: (b: BudgetBundle) => void;
  onDelete: (b: BudgetBundle) => void;
}> = ({ bundles, salesDaily, manualEntries, onNew, onEdit, onDelete }) => {
  const [filter, setFilter] = useState<'active' | 'done'>('active');
  const [open, setOpen] = useState<string | null>(null);
  const today = dateStr(new Date());

  // 품목·날짜별 실제 값 (구매목록의 빈박/실배 개수, 매출의 가구매비·순익)
  const byKey = useMemo(() => {
    const m = new Map<string, { binbak: number; silbae: number; hp: number; slot: number; profit: number | null }>();
    const get = (k: string) => { let v = m.get(k); if (!v) { v = { binbak: 0, silbae: 0, hp: 0, slot: 0, profit: null }; m.set(k, v); } return v; };
    for (const e of manualEntries) {
      if (!e.product || !e.date) continue;
      const v = get(`${e.date}|${norm(e.product)}`);
      if (e.silbae || String(e.orderNumber || '').includes('실배')) v.silbae++; else v.binbak++;
    }
    for (const s of salesDaily) {
      if (!s.product || !s.date) continue;
      const v = get(`${s.date}|${norm(s.product)}`);
      v.hp += -(s.housePurchase || 0);
      v.slot += -(s.solution || 0);
      // 업무일지 올리기 전(가구매비만 자동으로 생긴 줄)은 순익 없음
      const uploaded = (s.quantity || 0) !== 0 || (s.totalMargin || 0) !== 0 || (s.adCost || 0) !== 0;
      if (uploaded) v.profit = (v.profit || 0) + (s.totalMargin || 0) + (s.adCost || 0) + (s.housePurchase || 0) + (s.solution || 0) + (s.refund || 0);
    }
    return m;
  }, [manualEntries, salesDaily]);

  const calc = (b: BudgetBundle) => {
    const end = bundleEnd(b);
    const last = end < today ? end : today;
    const rows: DayRow[] = [];
    for (let dt = b.startDate; dt <= last; dt = addDays(dt, 1)) {
      const v = byKey.get(`${dt}|${norm(b.productName)}`);
      rows.push({ date: dt, binbak: v?.binbak || 0, silbae: v?.silbae || 0, hp: v?.hp || 0, slot: v?.slot || 0, profit: v?.profit ?? null });
    }
    const planned = bundlePlanned(b);
    const spentHp = rows.reduce((s, r) => s + r.hp, 0);
    const spentSlot = rows.reduce((s, r) => s + r.slot, 0);
    const spent = spentHp + spentSlot;
    const profit = rows.reduce((s, r) => s + (r.profit || 0), 0);
    const dayNo = today < b.startDate ? 0 : Math.min(b.days, rows.length);
    return { end, rows, planned, spent, spentHp, spentSlot, profit, dayNo, done: end < today };
  };

  const list = bundles
    .map(b => ({ b, c: calc(b) }))
    .filter(x => (filter === 'done') === x.c.done)
    .sort((x, y) => filter === 'done' ? y.b.startDate.localeCompare(x.b.startDate) : x.b.startDate.localeCompare(y.b.startDate));
  const activeCount = bundles.filter(b => bundleEnd(b) >= today).length;

  const sideBtn = (on: boolean) => `w-full px-3 py-2 rounded-xl text-xs font-black text-left transition-all ${on ? 'bg-gray-900 text-white' : 'bg-gray-100 text-gray-500 hover:bg-gray-200'}`;

  return (
    <section className="bg-white rounded-[32px] border border-gray-100 shadow-2xl p-6 animate-in fade-in duration-500">
      <div className="flex gap-5 items-start">
        <div className="w-28 flex-shrink-0 flex flex-col gap-2 sticky top-24">
          <button onClick={onNew} className="w-full px-3 py-2 rounded-xl text-xs font-black text-white bg-blue-600 hover:bg-blue-700 text-left">+ 예산 묶음</button>
          <button onClick={() => setFilter('active')} className={sideBtn(filter === 'active')}>진행 중 {activeCount}</button>
          <button onClick={() => setFilter('done')} className={sideBtn(filter === 'done')}>끝난 것 {bundles.length - activeCount}</button>
          <p className="text-[10px] text-gray-400 font-bold leading-relaxed mt-1">품목 탭 각 줄의 '예산' 버튼으로도 만들 수 있어요</p>
        </div>

        <div className="flex-1 min-w-0 max-w-2xl space-y-3">
          {list.length === 0 && (
            <div className="p-12 text-center text-sm font-bold text-gray-300">
              {filter === 'active' ? '진행 중인 예산 묶음이 없어요' : '끝난 예산 묶음이 없어요'}
            </div>
          )}
          {list.map(({ b, c }) => {
            const isOpen = open === b.id;
            const left = c.planned - c.spent;
            const pct = c.planned > 0 ? Math.min(100, Math.round(c.spent / c.planned * 100)) : 0;
            let cum = 0;
            const rowsWithCum = c.rows.map(r => { cum += r.profit || 0; return { ...r, cum }; });
            return (
              <div key={b.id} className={`rounded-2xl border ${isOpen ? 'border-blue-300' : 'border-gray-200'} bg-white`}>
                <button onClick={() => setOpen(isOpen ? null : b.id)} className="w-full text-left p-4">
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <span className="font-black text-gray-900">{b.productName}</span>
                      <span className="ml-2 text-[11px] font-bold text-gray-400">
                        {md(b.startDate)}~{md(c.end)} · {c.dayNo}/{b.days}일 · 빈박 {b.binbakPerDay}{b.silbaePerDay ? ` 실배 ${b.silbaePerDay}` : ''}/일
                      </span>
                      {b.memo && <span className="ml-2 text-[11px] font-bold text-pink-500">{b.memo}</span>}
                    </div>
                    <span className="text-gray-300 text-xs">{isOpen ? '▲' : '▼'}</span>
                  </div>
                  <div className="grid grid-cols-4 gap-2 mt-3">
                    <div><div className="text-[10px] font-bold text-gray-400">예정 예산</div><div className="text-sm font-black text-gray-800">{man(c.planned)}</div></div>
                    <div><div className="text-[10px] font-bold text-gray-400" title={`가구매비 ${won(c.spentHp)} + 슬롯 ${won(c.spentSlot)}`}>실제 비용</div><div className="text-sm font-black text-gray-800">{man(c.spent)}</div></div>
                    <div><div className="text-[10px] font-bold text-gray-400">남은 예산</div><div className={`text-sm font-black ${left < 0 ? 'text-red-500' : 'text-gray-800'}`}>{man(left)}</div></div>
                    <div><div className="text-[10px] font-bold text-gray-400">총 순익</div><div className={`text-sm font-black ${c.profit >= 0 ? 'text-emerald-600' : 'text-red-500'}`}>{c.profit >= 0 ? '+' : ''}{man(c.profit)}</div></div>
                  </div>
                  <div className="h-1.5 bg-gray-100 rounded-full overflow-hidden mt-3">
                    <div className={`h-full ${left < 0 ? 'bg-red-400' : 'bg-blue-500'}`} style={{ width: `${pct}%` }} />
                  </div>
                </button>

                {isOpen && (
                  <div className="border-t border-gray-100 px-4 pb-4 pt-3">
                    {c.rows.length === 0 ? (
                      <p className="text-xs font-bold text-gray-400 py-4 text-center">{md(b.startDate)}에 시작해요</p>
                    ) : (
                      <table className="w-full text-xs">
                        <thead className="text-gray-400 font-bold">
                          <tr>
                            <th className="text-left py-1">날짜</th>
                            <th className="text-right py-1" title="구매 탭에 적힌 그날 가구매 / 계획">빈박</th>
                            <th className="text-right py-1">실배</th>
                            <th className="text-right py-1" title="매출에 기록된 그날 가구매비">가구매비</th>
                            <th className="text-right py-1" title="매출에 기록된 그날 슬롯">슬롯</th>
                            <th className="text-right py-1" title="업무일지 올리면 기록되는 순익(가구매비 이미 뺀 값)">순익</th>
                            <th className="text-right py-1">누적 순익</th>
                          </tr>
                        </thead>
                        <tbody className="font-bold divide-y divide-gray-50">
                          {[...rowsWithCum].reverse().map(r => (
                            <tr key={r.date}>
                              <td className="py-1.5 text-gray-600">{md(r.date)}</td>
                              <td className={`py-1.5 text-right ${r.binbak < b.binbakPerDay ? 'text-gray-400' : 'text-gray-800'}`}>{r.binbak}<span className="text-gray-300">/{b.binbakPerDay}</span></td>
                              <td className={`py-1.5 text-right ${r.silbae < b.silbaePerDay ? 'text-gray-400' : 'text-orange-500'}`}>{r.silbae}<span className="text-gray-300">/{b.silbaePerDay}</span></td>
                              <td className="py-1.5 text-right text-gray-700">{r.hp ? won(r.hp) : '-'}</td>
                              <td className="py-1.5 text-right text-purple-500">{r.slot ? won(r.slot) : '-'}</td>
                              <td className={`py-1.5 text-right ${r.profit == null ? 'text-gray-300' : r.profit >= 0 ? 'text-emerald-600' : 'text-red-500'}`}>
                                {r.profit == null ? '업로드 전' : `${r.profit >= 0 ? '+' : ''}${won(r.profit)}`}
                              </td>
                              <td className={`py-1.5 text-right ${r.cum >= 0 ? 'text-gray-700' : 'text-red-500'}`}>{r.cum >= 0 ? '+' : ''}{won(r.cum)}</td>
                            </tr>
                          ))}
                        </tbody>
                        <tfoot className="font-black border-t-2 border-gray-200">
                          <tr>
                            <td className="py-1.5">합계</td>
                            <td className="py-1.5 text-right">{c.rows.reduce((s, r) => s + r.binbak, 0)}</td>
                            <td className="py-1.5 text-right text-orange-500">{c.rows.reduce((s, r) => s + r.silbae, 0)}</td>
                            <td className="py-1.5 text-right">{won(c.spentHp)}</td>
                            <td className="py-1.5 text-right text-purple-500">{won(c.spentSlot)}</td>
                            <td className={`py-1.5 text-right ${c.profit >= 0 ? 'text-emerald-600' : 'text-red-500'}`}>{c.profit >= 0 ? '+' : ''}{won(c.profit)}</td>
                            <td />
                          </tr>
                        </tfoot>
                      </table>
                    )}
                    <div className="flex justify-between items-center mt-3 text-[11px] font-bold text-gray-400">
                      <span>개당 빈박 {won(b.binbakUnit)} · 실배 {won(b.silbaeUnit)}{b.slotCost ? ` · 슬롯 예정 ${won(b.slotCost)}` : ''}</span>
                      <span className="flex gap-2">
                        <button onClick={() => onEdit(b)} className="px-3 py-1 rounded-lg bg-gray-100 text-gray-600 hover:bg-gray-200">고치기</button>
                        <button onClick={() => onDelete(b)} className="px-3 py-1 rounded-lg bg-red-50 text-red-500 hover:bg-red-100">삭제</button>
                      </span>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
};

export default BudgetPage;
