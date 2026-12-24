"use client";
import { useActionState, useRef, useState } from "react";
import { issueConnectUrlAction } from "@/lib/actions";

const inputCls = "mt-1 w-full rounded border border-slate-300 px-3 py-1.5 text-sm";
const labelCls = "text-xs font-medium text-slate-500";

// AI連携URLの発行。渡すのはURL1つだけの小さい表示
// （1行入力欄＋コピーボタン＋注意書き1行）。キー平文は画面に出さない。
export default function IssueConnectUrl() {
  const [state, formAction, pending] = useActionState(issueConnectUrlAction, null);
  const [copiedUrl, setCopiedUrl] = useState(null);
  const [copyFailed, setCopyFailed] = useState(false);
  const urlRef = useRef(null);
  const showBox = Boolean(state?.url) && copiedUrl !== state.url;

  async function copyUrl() {
    let copied = false;
    try {
      await navigator.clipboard.writeText(state.url);
      copied = true;
    } catch {
      urlRef.current?.select();
      copied = document.execCommand("copy");
    }
    if (!copied) {
      setCopyFailed(true);
      return;
    }
    setCopyFailed(false);
    setCopiedUrl(state.url);
  }

  return (
    <div>
      <form action={formAction} className="mt-3 flex flex-wrap items-end gap-2">
        <div>
          <label className={labelCls}>名前</label>
          <input name="name" placeholder="例: 自分のAI" className={inputCls} />
        </div>
        <div>
          <label className={labelCls}>権限</label>
          <select name="scopes" className={inputCls} defaultValue="read">
            <option value="read">読み取りのみ</option>
            <option value="write">読み取り＋送信</option>
          </select>
        </div>
        <button disabled={pending} className="rounded bg-slate-800 px-4 py-1.5 text-sm font-medium text-white hover:bg-slate-700 disabled:opacity-50">
          {pending ? "発行中…" : "AI連携URLを発行"}
        </button>
      </form>
      {showBox && (
        <div className="mt-3">
          <div className="flex flex-wrap items-center gap-2">
            <input ref={urlRef} readOnly value={state.url} aria-label="AI連携URL（このURLをあなたのAIに渡してください）"
              className="min-w-0 flex-1 rounded border border-slate-300 bg-slate-50 px-3 py-1.5 font-mono text-xs" />
            <button type="button" onClick={copyUrl}
              className="flex-none rounded bg-slate-800 px-3 py-1.5 text-sm font-medium text-white hover:bg-slate-700">
              AI連携URLをコピー
            </button>
          </div>
          <p className="mt-1 text-xs text-slate-400">※このURLをあなたのAIに渡してください。URL自体が鍵なので、他の人に渡さないでください。開いた先の本文は発行から24時間・最初に開いてから30分以内だけ表示されますが、AIの接続はキーを無効にするまで使えます。</p>
          {copyFailed && <p className="mt-1 text-xs text-red-600">コピーできませんでした。上のURLを選んでコピーしてください。</p>}
        </div>
      )}
      {state?.url && copiedUrl === state.url && (
        <p className="mt-3 text-sm text-slate-500">コピーしました。AI連携URLをあなたのAIにそのまま渡してください（開けなかったらAI連携URLを新しく発行してください）。</p>
      )}
    </div>
  );
}
