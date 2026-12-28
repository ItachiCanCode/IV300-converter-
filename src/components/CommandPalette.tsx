import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import { CornerDownLeft, Search, X } from 'lucide-react';
import { AERO_EASE, AERO_SHEET_SPRING } from './KineticMotion';
import { playPs5Sound } from '../utils/ps5Audio';

export interface PaletteCommand {
  id: string;
  group: string;
  label: string;
  hint?: string;
  run: () => void;
}

export function CommandPalette({
  open,
  onClose,
  commands,
}: {
  open: boolean;
  onClose: () => void;
  commands: readonly PaletteCommand[];
}) {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return commands;
    return commands.filter(
      (cmd) =>
        cmd.label.toLowerCase().includes(q) ||
        cmd.group.toLowerCase().includes(q) ||
        (cmd.hint?.toLowerCase().includes(q) ?? false)
    );
  }, [commands, query]);

  useEffect(() => {
    if (open) {
      setQuery('');
      setActiveIndex(0);
      window.setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [open]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  if (typeof document === 'undefined') return null;

  const runSelected = (cmd: PaletteCommand | undefined) => {
    if (!cmd) return;
    void playPs5Sound('select');
    onClose();
    cmd.run();
  };

  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          role="dialog"
          aria-modal="true"
          aria-label="Command Palette"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.14, ease: AERO_EASE }}
          className="fixed inset-0 z-[60] bg-black/75 backdrop-blur-md flex items-start justify-center p-4 pt-[12vh]"
          onClick={onClose}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.97, y: -8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.98, y: -6 }}
            transition={AERO_SHEET_SPRING}
            onClick={(e) => e.stopPropagation()}
            className="sony-panel w-full max-w-lg overflow-hidden"
          >
            <div className="flex items-center gap-2.5 px-4 py-3 border-b border-white/10">
              <Search className="w-4 h-4 theme-text-muted shrink-0" aria-hidden="true" />
              <input
                ref={inputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'ArrowDown') {
                    e.preventDefault();
                    setActiveIndex((i) => (filtered.length ? (i + 1) % filtered.length : 0));
                  } else if (e.key === 'ArrowUp') {
                    e.preventDefault();
                    setActiveIndex((i) =>
                      filtered.length ? (i - 1 + filtered.length) % filtered.length : 0
                    );
                  } else if (e.key === 'Enter') {
                    e.preventDefault();
                    runSelected(filtered[activeIndex]);
                  } else if (e.key === 'Escape') {
                    e.preventDefault();
                    onClose();
                  }
                }}
                placeholder="Type a command or preset..."
                aria-label="Search commands"
                className="flex-1 bg-transparent text-[13.5px] theme-text-primary placeholder:text-[#6E7785] focus:outline-none"
              />
              <button
                type="button"
                aria-label="Close command palette"
                onClick={onClose}
                className="w-7 h-7 rounded-[7px] border border-white/12 bg-white/[0.04] inline-flex items-center justify-center text-[#9AA3AE] hover:text-white cursor-pointer"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>

            <div className="max-h-[54vh] overflow-y-auto p-2 space-y-1">
              {filtered.length === 0 ? (
                <div className="px-3 py-6 text-center text-[12px] theme-text-muted">
                  No matching commands for &ldquo;{query}&rdquo;.
                </div>
              ) : (
                filtered.map((cmd, idx) => {
                  const active = idx === activeIndex;
                  return (
                    <button
                      key={cmd.id}
                      type="button"
                      onMouseEnter={() => setActiveIndex(idx)}
                      onClick={() => runSelected(cmd)}
                      className={`w-full flex items-center justify-between gap-3 px-3 py-2 rounded-[10px] text-left transition-colors cursor-pointer ${
                        active
                          ? 'bg-white text-[#040507]'
                          : 'theme-text-secondary hover:bg-white/[0.06] hover:theme-text-primary'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="text-[12.5px] font-medium truncate">{cmd.label}</div>
                        <div
                          className={`font-mono text-[9.5px] uppercase tracking-[0.06em] ${
                            active ? 'text-[#040507]/65' : 'theme-text-muted'
                          }`}
                        >
                          {cmd.group}
                        </div>
                      </div>
                      <div className="inline-flex items-center gap-1.5 shrink-0">
                        {cmd.hint && (
                          <span
                            className={`font-mono text-[10px] px-1.5 py-0.5 rounded-[4px] border ${
                              active
                                ? 'border-[#040507]/20 bg-[#040507]/10 text-[#040507]'
                                : 'border-white/12 bg-white/[0.04] text-[#9AA3AE]'
                            }`}
                          >
                            {cmd.hint}
                          </span>
                        )}
                        {active && <CornerDownLeft className="w-3.5 h-3.5 opacity-70" aria-hidden="true" />}
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
}
