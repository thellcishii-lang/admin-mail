"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";

// 受信トレイの再読み込み。押したら「読み込み中…」でボタンを止め、
// 終わったら「✓ 読み込みました」を出す。メールが増えていなくても、
// 隣の「最終読み込み HH:MM:SS」が進むので、再読み込みされたと分かる。
export default function ReloadButton({ loadedAt }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [done, setDone] = useState(false);
  const clicked = useRef(false);

  useEffect(() => {
    if (pending || !clicked.current) return;
    clicked.current = false;
    setDone(true);
    const t = setTimeout(() => setDone(false), 3000);
    return () => clearTimeout(t);
  }, [pending, loadedAt]);

  return (
    <span className="flex items-center gap-2">
      <button
        type="button"
        disabled={pending}
        onClick={() => {
          clicked.current = true;
          setDone(false);
          startTransition(() => router.refresh());
        }}
        className={`rounded-full border px-4 py-1.5 text-sm font-bold ${
          pending
            ? "cursor-wait border-gray-300 bg-gray-100 text-gray-400"
            : done
              ? "border-emerald-300 bg-emerald-50 text-emerald-700"
              : "border-gray-300 text-gray-700 hover:bg-gray-50"
        }`}
      >
        {pending ? (
          <>
            <span className="mr-1 inline-block animate-spin">⟳</span>読み込み中…
          </>
        ) : done ? (
          "✓ 読み込みました"
        ) : (
          "再読み込み"
        )}
      </button>
      <span className="text-xs text-slate-400">最終読み込み {loadedAt}</span>
    </span>
  );
}
