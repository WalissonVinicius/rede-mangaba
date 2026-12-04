"use client";

import { Check, Link2 } from "lucide-react";
import { useState } from "react";
import { selectionHash } from "../lib/selection-link";
import { ActionButton } from "./site-actions";
import "./share-selection.css";

export default function ShareSelection({ ids, onCopied }: { ids: string[]; onCopied: () => void }) {
  const hash = selectionHash(ids);
  const [feedback, setFeedback] = useState<{
    hash: string | null;
    message: string;
    copied?: boolean;
    manualLink?: string;
  }>();
  const status = feedback?.hash === hash ? feedback : undefined;

  if (!ids.length) return null;

  async function copy() {
    if (!hash) {
      setFeedback({ hash, message: "Esta seleção é grande demais para um link." });
      return;
    }

    const url = new URL(window.location.href);
    url.search = "";
    url.hash = hash;

    try {
      await navigator.clipboard.writeText(url.href);
      setFeedback({ hash, message: "", copied: true });
      onCopied();
    } catch {
      setFeedback({ hash, message: "Copie o endereço no campo abaixo.", manualLink: url.href });
    }
  }

  return <div className="share-selection">
    <ActionButton variant="secondary" onClick={copy}>
      {status?.copied ? <Check size={16} aria-hidden="true" /> : <Link2 size={16} aria-hidden="true" />}
      Copiar link da seleção
    </ActionButton>
    <p className="share-selection-status" role="status">{status?.message}</p>
    {status?.manualLink && <label className="share-selection-address">
      Link da seleção
      <input type="text" value={status.manualLink} readOnly onFocus={event => event.currentTarget.select()} />
    </label>}
  </div>;
}
