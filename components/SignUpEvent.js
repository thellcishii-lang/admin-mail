"use client";

import { useEffect, useRef } from "react";
import { GTM_ID } from "@/components/Gtm";

// 申込み完了（/settings?welcome=1）で1回だけ sign_up を dataLayer へ push する。
// ログイン後の画面には常設のGTMを置かないため、ここでGTMを読み込んでから push する。
// GTM側で sign_up トリガー → GA4イベントへの対応付けが必要。
export default function SignUpEvent() {
  const sent = useRef(false);

  useEffect(() => {
    if (sent.current) return;
    sent.current = true;
    try {
      if (sessionStorage.getItem("htmlmail_signup_sent")) return;
      sessionStorage.setItem("htmlmail_signup_sent", "1");
    } catch {
      // sessionStorageが使えない環境ではそのまま送る
    }

    window.dataLayer = window.dataLayer || [];
    if (!window.__htmlmailGtmLoaded) {
      window.__htmlmailGtmLoaded = true;
      window.dataLayer.push({ "gtm.start": new Date().getTime(), event: "gtm.js" });
      const j = document.createElement("script");
      j.async = true;
      j.src = "https://www.googletagmanager.com/gtm.js?id=" + GTM_ID;
      document.head.appendChild(j);
    }
    window.dataLayer.push({ event: "sign_up", method: "html-mail" });

    // 再読み込みで二重に送らないよう、welcomeパラメータをURLから外す（表示はそのまま）
    try {
      const url = new URL(window.location.href);
      url.searchParams.delete("welcome");
      window.history.replaceState(null, "", url);
    } catch {
      // URL書き換えに失敗しても計測自体は済んでいる
    }
  }, []);

  return null;
}
