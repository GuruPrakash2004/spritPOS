// Sales Invoice's header boxes in the Doc Designer's order: Sales Person, the designer's Location and Currency, and any field
// added there. Location and Currency are shown, not chosen: the web books every bill at the shop's own stock location and in
// rupees (the desktop stores no currency on a sales bill).

import { useEffect, useState } from 'react';
import DesignerHeader from './DesignerHeader';
import { getLocations } from '../../lib/api';
import { applyDefinition } from '../../lib/designerFields';
import { field, label as labelClass } from '../../lib/styles';

const FIXED = [{ key: 'location', label: 'Location' }, { key: 'currency', label: 'Currency' }];

/** A box that only shows its value. */
function Shown({ f, value }) {
  return (
    <div className="min-w-0">
      <label htmlFor={`si-${f.key}`} className={labelClass}>{f.label}</label>
      <input id={`si-${f.key}`} value={value} readOnly tabIndex={-1} className={`${field} h-8 w-full py-1 text-xs`} />
    </div>
  );
}

/** The name of the stock location bills are booked at (the first real row of Location Master). */
function StockLocation({ f }) {
  const [name, setName] = useState('');
  useEffect(() => { getLocations().then(list => setName(list.find(l => l.code !== '-')?.name ?? '')).catch(() => undefined); }, []);
  return <Shown f={f} value={name} />;
}

/** Renders the sales header boxes. */
export default function SalesHeader({ screen, bill, salesperson }) {
  const listed = new Set((screen?.fields ?? []).map(f => f.web_key));
  const [location, currency] = applyDefinition(FIXED, screen);
  const widgets = {
    salesperson,
    location: listed.has('location') && !location.hidden && <StockLocation f={location} />,
    currency: listed.has('currency') && !currency.hidden && <Shown f={currency} value="Rupees" />,
  };
  return <DesignerHeader screen={screen} bill={bill} idPrefix="si" widgets={widgets} />;
}
