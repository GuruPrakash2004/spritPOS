// A figure typed into a Purchase Bill grid cell (quantity, rate, cess): never below zero, whole for a quantity.

/** Renders one number box of the grid. */
export default function NumberCell({ value, whole, disabled, readOnly, onChange, className, label }) {
  return (
    <input
      type="number" min={0} step={whole ? 1 : 0.01} disabled={disabled} readOnly={readOnly} value={value || ''} placeholder="0"
      onChange={e => onChange(Math.max(0, whole ? Math.floor(Number(e.target.value)) || 0 : Number(e.target.value) || 0))}
      className={className} aria-label={label}
    />
  );
}
