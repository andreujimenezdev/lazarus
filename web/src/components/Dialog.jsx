import { useCallback, useEffect, useRef, useState } from "react";
import { IconClose } from "./icons.jsx";

/**
 * Diálogos in-app en sustitución de los nativos `window.prompt`/`confirm`, que en
 * el WebView de Android son feos, bloqueantes, poco táctiles y, en algunos
 * casos, `prompt` viene directamente desactivado. Reutilizan los estilos
 * `.modal` ya existentes y se manejan por teclado (Enter acepta, Esc cancela).
 */

function useEscape(onCancel) {
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Escape") onCancel();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onCancel]);
}

export function ConfirmDialog({
  title,
  message,
  confirmLabel = "Confirmar",
  cancelLabel = "Cancelar",
  danger = false,
  onConfirm,
  onCancel,
}) {
  useEscape(onCancel);
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Enter") onConfirm();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onConfirm]);

  return (
    <div className="modal" onClick={onCancel}>
      <div
        className="modal__body dialog"
        onClick={(e) => e.stopPropagation()}
        role="alertdialog"
        aria-modal="true"
      >
        <div className="modal__head">
          <span className="modal__title">{title}</span>
          <button
            className="icon-btn"
            onClick={onCancel}
            title="Cancelar"
            aria-label="Cancelar"
            type="button"
          >
            <IconClose size={15} />
          </button>
        </div>
        <div className="dialog__body">
          {message && <p className="dialog__msg">{message}</p>}
          <div className="dialog__actions">
            <button className="btn btn--ghost" onClick={onCancel} type="button">
              {cancelLabel}
            </button>
            <button
              className={`btn ${danger ? "btn--danger" : ""}`}
              onClick={onConfirm}
              type="button"
              autoFocus
            >
              {confirmLabel}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export function PromptDialog({
  title,
  message,
  label,
  placeholder,
  initial = "",
  confirmLabel = "Aceptar",
  cancelLabel = "Cancelar",
  allowEmpty = false,
  onCancel,
  onSubmit,
}) {
  const [value, setValue] = useState(initial);
  const inputRef = useRef(null);

  useEffect(() => {
    const el = inputRef.current;
    if (el) {
      el.focus();
      el.select();
    }
  }, []);

  useEscape(onCancel);

  function submit(e) {
    e?.preventDefault();
    const v = value.trim();
    if (!v && !allowEmpty) return;
    onSubmit(v);
  }

  const empty = !value.trim();

  return (
    <div className="modal" onClick={onCancel}>
      <form
        className="modal__body dialog"
        onClick={(e) => e.stopPropagation()}
        onSubmit={submit}
      >
        <div className="modal__head">
          <span className="modal__title">{title}</span>
          <button
            type="button"
            className="icon-btn"
            onClick={onCancel}
            title="Cancelar"
            aria-label="Cancelar"
          >
            <IconClose size={15} />
          </button>
        </div>
        <div className="dialog__body">
          {message && <p className="dialog__msg">{message}</p>}
          {label && <label className="dialog__label">{label}</label>}
          <input
            className="input"
            ref={inputRef}
            value={value}
            placeholder={placeholder}
            onChange={(e) => setValue(e.target.value)}
          />
          <div className="dialog__actions">
            <button type="button" className="btn btn--ghost" onClick={onCancel}>
              {cancelLabel}
            </button>
            <button type="submit" className="btn" disabled={empty && !allowEmpty}>
              {confirmLabel}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}

/**
 * Hook para pedir confirmación o texto desde cualquier componente. Devuelve
 * `confirm` y `prompt` (que devuelven una Promise) más `dialog`, el nodo a
 * renderizar al final del componente.
 */
export function useDialogs() {
  const [state, setState] = useState(null);

  const close = useCallback((result) => {
    setState((s) => {
      if (s?.resolve) s.resolve(result);
      return null;
    });
  }, []);

  const confirm = useCallback(
    (opts) =>
      new Promise((resolve) =>
        setState({ kind: "confirm", resolve, ...opts }),
      ),
    [],
  );

  const prompt = useCallback(
    (opts) =>
      new Promise((resolve) =>
        setState({ kind: "prompt", resolve, ...opts }),
      ),
    [],
  );

  const dialog = state
    ? state.kind === "confirm"
      ? (
        <ConfirmDialog
          {...state}
          onCancel={() => close(false)}
          onConfirm={() => close(true)}
        />
      )
      : (
        <PromptDialog
          {...state}
          onCancel={() => close(null)}
          onSubmit={(v) => close(v)}
        />
      )
    : null;

  return { confirm, prompt, dialog };
}
