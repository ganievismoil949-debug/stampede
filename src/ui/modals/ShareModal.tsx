// Share link, embed snippet, PNG / JSON export and JSON import.
import { useReactFlow } from '@xyflow/react';
import { Check, Copy, FileJson, ImageDown, Link, Share2, Upload } from 'lucide-react';
import { type ChangeEvent, useMemo, useRef, useState } from 'react';
import { downloadJson, exportPng } from '../../lib/exportImage';
import { parseDesignJson, shareUrl } from '../../lib/share';
import { controller } from '../../sim/controller';
import { useApp } from '../../store/appStore';
import { useDesign } from '../../store/designStore';
import { Button, Modal } from '../primitives';

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  }
}

function CopyField({ label, value, hint }: { label: string; value: string; hint?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div>
      <div className="mb-1.5 flex items-baseline justify-between">
        <span className="text-[12px] font-medium text-slate-300">{label}</span>
        {hint && <span className="text-[11px] text-slate-500">{hint}</span>}
      </div>
      <div className="flex gap-2">
        <input
          readOnly
          value={value}
          onFocus={(e) => e.target.select()}
          className="h-9 min-w-0 flex-1 rounded-lg border border-white/10 bg-black/30 px-3 font-mono text-[11.5px] text-slate-300 outline-none focus:border-cyan-400/50"
          aria-label={label}
        />
        <Button
          variant={copied ? 'success' : 'secondary'}
          className="h-9 w-24"
          onClick={async () => {
            if (await copyText(value)) {
              setCopied(true);
              setTimeout(() => setCopied(false), 1600);
            }
          }}
        >
          {copied ? <Check size={14} /> : <Copy size={14} />} {copied ? 'Copied' : 'Copy'}
        </Button>
      </div>
    </div>
  );
}

export function ShareModal() {
  const close = useApp((s) => s.closeModal);
  const toast = useApp((s) => s.toast);
  const mode = useApp((s) => s.mode);
  const version = useDesign((s) => s.saveVersion);
  const { getNodes, getNodesBounds } = useReactFlow();
  const file = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const design = useMemo(() => useDesign.getState().getDesign(), [version]);
  const name = design.name || 'Untitled design';
  const link = useMemo(() => shareUrl(design), [design]);
  const embed = useMemo(
    () =>
      `<iframe src="${shareUrl(design, { embed: true })}" width="100%" height="560" style="border:0;border-radius:12px" loading="lazy" title="${name.replace(/[<>"&]/g, '')} — Stampede"></iframe>`,
    [design, name],
  );

  const png = async () => {
    const nodes = getNodes();
    if (!nodes.length) {
      toast('Nothing to export yet — add some components first.', 'warn');
      return;
    }
    setBusy(true);
    try {
      await exportPng(getNodesBounds(nodes), name);
      toast('PNG downloaded.', 'success');
    } catch (err) {
      toast(`Export failed: ${err instanceof Error ? err.message : String(err)}`, 'error');
    } finally {
      setBusy(false);
    }
  };

  const onImport = async (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    if (f.size > 2_000_000) {
      toast('That file is too large to be a Stampede design.', 'error');
      return;
    }
    const d = parseDesignJson(await f.text());
    if (!d) {
      toast('That file is not a Stampede design.', 'error');
      return;
    }
    if (mode === 'challenge') controller.openSandbox(d);
    else {
      useDesign.getState().loadDesign(d);
      controller.reset();
    }
    close();
    toast(`Imported “${d.name}”. Ctrl+Z undoes the import.`, 'success');
  };

  return (
    <Modal
      open
      onClose={close}
      width="max-w-xl"
      title={
        <span className="flex items-center gap-2">
          <Share2 size={18} className="text-cyan-300" /> Share &amp; export
        </span>
      }
      subtitle="The whole design lives in the link itself — no account, no server, nothing uploaded."
    >
      <div className="space-y-5 px-6 py-5">
        <CopyField label="Link to this design" value={link} hint={`${link.length.toLocaleString()} characters`} />
        <CopyField label="Embed in a blog post or docs" value={embed} hint="live, interactive, read-only" />
        <div>
          <div className="mb-1.5 text-[12px] font-medium text-slate-300">Export</div>
          <div className="grid grid-cols-3 gap-2">
            <Button variant="secondary" className="h-10" onClick={png} disabled={busy}>
              <ImageDown size={15} /> {busy ? 'Rendering…' : 'PNG image'}
            </Button>
            <Button variant="secondary" className="h-10" onClick={() => downloadJson(design, name)}>
              <FileJson size={15} /> JSON file
            </Button>
            <Button variant="secondary" className="h-10" onClick={() => file.current?.click()}>
              <Upload size={15} /> Import JSON
            </Button>
          </div>
          <input ref={file} type="file" accept="application/json,.json" className="hidden" onChange={onImport} />
        </div>
        <p className="flex gap-2 text-[11.5px] leading-snug text-slate-500">
          <Link size={13} className="mt-px shrink-0" />
          Anyone with the link sees your design exactly as it is now — later edits are not synced. Shared links open in the sandbox.
        </p>
      </div>
    </Modal>
  );
}
