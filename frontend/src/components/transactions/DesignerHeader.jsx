// The header boxes of a bill in the Doc Designer's order (lib/headerSlots.js): the web app's own boxes and the designer's
// extra fields side by side, as cells of the parent's grid.

import { Fragment } from 'react';
import DefinedExtras from '../masters/DefinedExtras';
import { headerSlots } from '../../lib/headerSlots';

/** Renders the designer header boxes. */
export default function DesignerHeader({ screen, widgets, bill, idPrefix }) {
  return headerSlots(screen, widgets, bill.fields).map(slot => (slot.extra
    ? <DefinedExtras key={slot.key} compact fields={[slot.extra]} form={bill.form} onChange={bill.setForm} errors={bill.errors} idPrefix={idPrefix} />
    : <Fragment key={slot.key}>{slot.widget}</Fragment>));
}
