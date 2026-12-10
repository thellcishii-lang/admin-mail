"use client";
import { useState } from "react";

export default function CopyConnectBlock({ text }) {
  const [copied, setCopied] = useState(false);
  return (
    <div>
      <textarea readOnly rows={9} value={text} className="mt-2 w-full rounded border border-amber-300 bg-white p-2 font-mono text-sm" />
      <button type="button" className="mt-2 rounded bg-slate-800 px-3 py-1.5 text-sm font-medium text-white hover:bg-slate-700"
        onClick={async () => { await navigator.clipboard.writeText(text); setCopied(true); }}>
        {copied ? "コピーしました" : "接続一式をコピー"}
      </button>
    </div>
  );
}
