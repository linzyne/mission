import React, { useEffect, useState } from 'react';
import { doc, onSnapshot } from 'firebase/firestore';
import { db } from '../services/firebase';
import { setDoc } from '../services/history';

type CsItem = { id: string; text: string; done: boolean; at: number };

// 관리자 화면 오른쪽에 떠 있는 'CS진행중' 메모지 — 계정 공용(settings/csNotes), 다른 PC에서도 같이 보임
export default function CsNoteBox({ settingsCol }: { settingsCol: string }) {
  const [items, setItems] = useState<CsItem[]>([]);
  const [text, setText] = useState('');
  const [open, setOpen] = useState(() => { try { return localStorage.getItem('csNoteOpen') !== '0'; } catch { return true; } });
  const ref = doc(db, settingsCol, 'csNotes');

  useEffect(() => {
    const unsub = onSnapshot(ref, d => setItems((d.data()?.items as CsItem[]) || []), () => {});
    return () => unsub();
  }, [settingsCol]);

  const save = (next: CsItem[]) => { setItems(next); setDoc(ref, { items: next }); };
  const toggleOpen = () => { const v = !open; setOpen(v); try { localStorage.setItem('csNoteOpen', v ? '1' : '0'); } catch {} };
  const add = () => {
    const t = text.trim();
    if (!t) return;
    save([...items, { id: `${Date.now()}`, text: t, done: false, at: Date.now() }]);
    setText('');
  };

  const sorted = [...items].sort((a, b) => Number(a.done) - Number(b.done) || a.at - b.at);
  const left = items.filter(i => !i.done).length;

  if (!open) {
    return (
      <button onClick={toggleOpen}
        className="fixed right-3 top-28 z-40 px-3 py-2 bg-yellow-200 text-yellow-900 text-xs font-black shadow-md rotate-1 hover:rotate-0 transition-transform">
        CS진행중 {left > 0 && <span className="ml-1 px-1.5 rounded-full bg-red-500 text-white">{left}</span>}
      </button>
    );
  }

  return (
    <div className="fixed right-3 top-28 z-40 w-56 bg-yellow-100 shadow-lg border-t-[14px] border-yellow-300 rotate-[0.5deg]">
      <div className="flex items-center justify-between px-3 pt-2">
        <span className="text-sm font-black text-yellow-900">CS진행중 {left > 0 && <span className="text-red-500">{left}</span>}</span>
        <button onClick={toggleOpen} className="text-yellow-700 hover:text-yellow-900 text-xs font-black" title="접기">—</button>
      </div>
      <ul className="px-3 py-2 space-y-1 max-h-72 overflow-y-auto">
        {sorted.length === 0 && <li className="text-xs text-yellow-700/60">없음</li>}
        {sorted.map(it => (
          <li key={it.id} className="group flex items-start gap-1.5 text-xs">
            <input type="checkbox" checked={it.done} className="mt-0.5 accent-yellow-600"
              onChange={() => save(items.map(i => i.id === it.id ? { ...i, done: !i.done } : i))} />
            <span className={`flex-1 break-all ${it.done ? 'line-through text-yellow-800/40' : 'text-yellow-950'}`}>{it.text}</span>
            <button onClick={() => save(items.filter(i => i.id !== it.id))}
              className="opacity-0 group-hover:opacity-100 text-yellow-700 hover:text-red-500 font-black" title="삭제">×</button>
          </li>
        ))}
      </ul>
      <div className="px-3 pb-3">
        <input value={text} onChange={e => setText(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) add(); }}
          placeholder="+ 추가 (Enter)"
          className="w-full bg-transparent border-b border-yellow-400 text-xs py-1 outline-none placeholder:text-yellow-700/50" />
      </div>
    </div>
  );
}
