// Generic dialog. Portalled to <body> so it sits above the header and sidebar.
// Keyboard (useDialogKeys): focus moves in on open (autoFocus, else the first field, else the main footer
// button), Tab stays inside, Esc closes the top dialog, and focus returns afterwards. A backdrop click closes it.
// Pass `footer` for the button row (put the main action last) and `wide` for large content (`wide="xl"`: almost the whole screen, for a report grid).
// Pass `draggable` to let the user drag the dialog by its title bar; it stays inside the window.

import { useId, useRef, } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { iconButton } from '../../lib/styles';
import { useDialogKeys } from './useDialogKeys';
import { useExitGhost } from './useExitGhost';
import { useDraggableDialog } from './useDraggableDialog';

/** Renders the modal component. */
export default function Modal({ title, onClose, children, footer, wide = false, draggable = false, dense = false }

) {
  const titleId = useId();
  const ref = useRef(null);
  const backdropRef = useRef(null);
  useDialogKeys(ref, onClose);
  useExitGhost(backdropRef);   // the dialog fades out when it closes
  const drag = useDraggableDialog(ref);

  /** Backdrop click closes, unless the click ended a drag of the dialog. */
  const onBackdropClick = () => { if (!drag.consumeDrag()) onClose?.(); };

  return createPortal(
    <div ref={backdropRef} className="modal-backdrop fixed inset-0 z-[900] flex items-center justify-center bg-black/65 p-4 dark:bg-black/80" onClick={onBackdropClick}>
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onClick={e => e.stopPropagation()}
        style={draggable ? { translate: `${drag.offset.x}px ${drag.offset.y}px` } : undefined}
        className={`flex w-full flex-col overflow-hidden rounded-2xl border border-[#E3D9CD] bg-[#FFFCF7] text-[#29231F] shadow-2xl dark:border-[#2A2A2A] dark:bg-[#141414] dark:text-stone-100 animate-slideUp ${wide === 'xl' ? 'h-[92vh] max-w-[96vw]' : `${dense ? 'max-h-[96vh]' : 'max-h-[85vh]'} ${wide ? 'max-w-4xl' : 'max-w-lg'}`}`}
      >
        <div
          {...(draggable ? drag.headerProps : {})}
          title={draggable ? 'Drag to move' : undefined}
          className={`flex items-center justify-between gap-4 border-b border-[#E3D9CD] bg-[#FAF6EF] px-5 ${dense ? 'py-1.5' : 'py-4'} dark:border-[#2A2A2A] dark:bg-[#181818] ${draggable ? 'cursor-move touch-none select-none' : ''}`}
        >
          <h3 id={titleId} className="text-sm font-bold text-[#29231F] dark:text-stone-50">{title}</h3>
          <button onClick={onClose} tabIndex={-1} className={`${iconButton} -mr-2 text-stone-500 hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-100`} aria-label="Close" title="Close (Esc)"><X size={16} /></button>
        </div>
        <div data-dialog-body className={`flex-1 overflow-auto ${dense ? 'p-3' : 'p-5'} text-xs text-stone-700 dark:text-stone-200`}>{children}</div>
        {footer && <div data-dialog-footer className={`flex justify-end gap-2 border-t border-[#E3D9CD] bg-[#F5F1E9] px-5 ${dense ? 'py-2' : 'py-3'} dark:border-[#2A2A2A] dark:bg-[#101010]`}>{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}
