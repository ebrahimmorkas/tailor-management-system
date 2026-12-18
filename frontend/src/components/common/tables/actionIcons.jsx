// Icons for the table's row actions. An action without its own `icon` gets
// the one matching its label here (case-insensitive); an action with
// neither is shown as text.
const Svg = ({ children }) => (
  <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8} aria-hidden="true">
    {children}
  </svg>
);

export const EditIcon = () => (
  <Svg><path strokeLinecap="round" strokeLinejoin="round" d="M16.862 4.487l1.687-1.688a1.875 1.875 0 112.652 2.652L10.582 16.07a4.5 4.5 0 01-1.897 1.13L6 18l.8-2.685a4.5 4.5 0 011.13-1.897l8.932-8.931zm0 0L19.5 7.125M18 14v4.75A2.25 2.25 0 0115.75 21H5.25A2.25 2.25 0 013 18.75V8.25A2.25 2.25 0 015.25 6H10" /></Svg>
);
export const DeleteIcon = () => (
  <Svg><path strokeLinecap="round" strokeLinejoin="round" d="M14.74 9l-.346 9m-4.788 0L9.26 9m9.968-3.21c.342.052.682.107 1.022.166m-1.022-.165L18.16 19.673a2.25 2.25 0 01-2.244 2.077H8.084a2.25 2.25 0 01-2.244-2.077L4.772 5.79m14.456 0a48.108 48.108 0 00-3.478-.397m-12 .562c.34-.059.68-.114 1.022-.165m0 0a48.11 48.11 0 013.478-.397m7.5 0v-.916c0-1.18-.91-2.164-2.09-2.201a51.964 51.964 0 00-3.32 0c-1.18.037-2.09 1.022-2.09 2.201v.916m7.5 0a48.667 48.667 0 00-7.5 0" /></Svg>
);
export const ViewIcon = () => (
  <Svg>
    <path strokeLinecap="round" strokeLinejoin="round" d="M2.036 12.322a1.012 1.012 0 010-.639C3.423 7.51 7.36 4.5 12 4.5c4.638 0 8.573 3.007 9.963 7.178.07.207.07.431 0 .639C20.577 16.49 16.64 19.5 12 19.5c-4.638 0-8.573-3.007-9.963-7.178z" />
    <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
  </Svg>
);
// Deactivate: a circle with a slash. Activate: a circle with a tick.
export const DeactivateIcon = () => (
  <Svg><path strokeLinecap="round" strokeLinejoin="round" d="M18.364 18.364A9 9 0 005.636 5.636m12.728 12.728A9 9 0 015.636 5.636m12.728 12.728L5.636 5.636" /></Svg>
);
export const ActivateIcon = () => (
  <Svg><path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75L11.25 15 15 9.75M21 12a9 9 0 11-18 0 9 9 0 0118 0z" /></Svg>
);
export const DefaultIcon = () => (
  <Svg><path strokeLinecap="round" strokeLinejoin="round" d="M11.48 3.499a.562.562 0 011.04 0l2.125 5.111a.563.563 0 00.475.345l5.518.442c.499.04.701.663.321.988l-4.204 3.602a.563.563 0 00-.182.557l1.285 5.385a.562.562 0 01-.84.61l-4.725-2.885a.563.563 0 00-.586 0L6.982 20.54a.562.562 0 01-.84-.61l1.285-5.386a.562.562 0 00-.182-.557l-4.204-3.602a.563.563 0 01.321-.988l5.518-.442a.563.563 0 00.475-.345L11.48 3.5z" /></Svg>
);

// Stock: plus in a box, minus in a box, sliders, a clock with a back arrow.
export const IncreaseIcon = () => (
  <Svg><path strokeLinecap="round" strokeLinejoin="round" d="M12 9v6m3-3H9m12 0a9 9 0 11-18 0 9 9 0 0118 0z" /></Svg>
);
export const DecreaseIcon = () => (
  <Svg><path strokeLinecap="round" strokeLinejoin="round" d="M15 12H9m12 0a9 9 0 11-18 0 9 9 0 0118 0z" /></Svg>
);
export const AdjustIcon = () => (
  <Svg><path strokeLinecap="round" strokeLinejoin="round" d="M10.5 6h9.75M10.5 6a1.5 1.5 0 11-3 0m3 0a1.5 1.5 0 10-3 0M3.75 6H7.5m3 12h9.75m-9.75 0a1.5 1.5 0 01-3 0m3 0a1.5 1.5 0 00-3 0m-3.75 0H7.5m9-6h3.75m-3.75 0a1.5 1.5 0 01-3 0m3 0a1.5 1.5 0 00-3 0m-9.75 0h9.75" /></Svg>
);
export const HistoryIcon = () => (
  <Svg><path strokeLinecap="round" strokeLinejoin="round" d="M12 6v6h4.5m4.5 0a9 9 0 11-2.64-6.36M21 3v4.5h-4.5" /></Svg>
);

// Work: a briefcase (open an order's work), an arrow out of a box (hand
// over / give out), an arrow into a tray (receive / done), two arrows
// (reassign), a cross in a circle (cancel), a truck (deliver), a back arrow (undo).
export const WorkIcon = () => (
  <Svg><path strokeLinecap="round" strokeLinejoin="round" d="M20.25 14.15v4.25c0 1.094-.787 2.036-1.872 2.18-2.087.277-4.216.42-6.378.42s-4.291-.143-6.378-.42c-1.085-.144-1.872-1.086-1.872-2.18v-4.25m16.5 0a2.18 2.18 0 00.75-1.661V8.706c0-1.081-.768-2.015-1.837-2.175a48.114 48.114 0 00-3.413-.387m4.5 8.006c-.194.165-.42.295-.673.38A23.978 23.978 0 0112 15.75c-2.648 0-5.195-.429-7.577-1.22a2.016 2.016 0 01-.673-.38m0 0A2.18 2.18 0 013 12.489V8.706c0-1.081.768-2.015 1.837-2.175a48.111 48.111 0 013.413-.387m7.5 0V5.25A2.25 2.25 0 0013.5 3h-3a2.25 2.25 0 00-2.25 2.25v.894m7.5 0a48.667 48.667 0 00-7.5 0" /></Svg>
);
export const GiveIcon = () => (
  <Svg><path strokeLinecap="round" strokeLinejoin="round" d="M9 8.25H7.5a2.25 2.25 0 00-2.25 2.25v9a2.25 2.25 0 002.25 2.25h9a2.25 2.25 0 002.25-2.25v-9a2.25 2.25 0 00-2.25-2.25H15m0-3l-3-3m0 0l-3 3m3-3V15" /></Svg>
);
export const ReceiveIcon = () => (
  <Svg><path strokeLinecap="round" strokeLinejoin="round" d="M9 8.25H7.5a2.25 2.25 0 00-2.25 2.25v9a2.25 2.25 0 002.25 2.25h9a2.25 2.25 0 002.25-2.25v-9a2.25 2.25 0 00-2.25-2.25H15M9 12l3 3m0 0l3-3m-3 3V2.25" /></Svg>
);
export const ReassignIcon = () => (
  <Svg><path strokeLinecap="round" strokeLinejoin="round" d="M7.5 21L3 16.5m0 0L7.5 12M3 16.5h13.5m0-13.5L21 7.5m0 0L16.5 12M21 7.5H7.5" /></Svg>
);
export const CancelIcon = () => (
  <Svg><path strokeLinecap="round" strokeLinejoin="round" d="M9.75 9.75l4.5 4.5m0-4.5l-4.5 4.5M21 12a9 9 0 11-18 0 9 9 0 0118 0z" /></Svg>
);
export const DeliverIcon = () => (
  <Svg><path strokeLinecap="round" strokeLinejoin="round" d="M8.25 18.75a1.5 1.5 0 01-3 0m3 0a1.5 1.5 0 00-3 0m3 0h6m-9 0H3.375a1.125 1.125 0 01-1.125-1.125V14.25m17.25 4.5a1.5 1.5 0 01-3 0m3 0a1.5 1.5 0 00-3 0m3 0h1.125c.621 0 1.129-.504 1.09-1.124a17.902 17.902 0 00-3.213-9.193 2.056 2.056 0 00-1.58-.86H14.25M16.5 18.75h-2.25m0-11.177v-.958c0-.568-.422-1.048-.987-1.106a48.554 48.554 0 00-10.026 0 1.106 1.106 0 00-.987 1.106v7.635m12-6.677v6.677m0 4.5v-4.5m0 0h-12" /></Svg>
);
export const UndoIcon = () => (
  <Svg><path strokeLinecap="round" strokeLinejoin="round" d="M9 15L3 9m0 0l6-6M3 9h12a6 6 0 010 12h-3" /></Svg>
);

// A ruler: a customer's saved measurements.
export const MeasurementsIcon = () => (
  <Svg><path strokeLinecap="round" strokeLinejoin="round" d="M3.75 15.75l12-12 4.5 4.5-12 12-4.5-4.5zM7.5 12l1.5 1.5M10.5 9l1.5 1.5M13.5 6l1.5 1.5" /></Svg>
);

const ICONS_BY_LABEL = {
  measurements: MeasurementsIcon,
  'saved measurements': MeasurementsIcon,
  edit: EditIcon,
  delete: DeleteIcon,
  remove: DeleteIcon,
  view: ViewIcon,
  activate: ActivateIcon,
  deactivate: DeactivateIcon,
  'set as default': DefaultIcon,
  increase: IncreaseIcon,
  'increase stock': IncreaseIcon,
  decrease: DecreaseIcon,
  'decrease stock': DecreaseIcon,
  adjust: AdjustIcon,
  'adjust stock': AdjustIcon,
  history: HistoryIcon,
  'stock history': HistoryIcon,
  work: WorkIcon,
  'assign work': WorkIcon,
  'work & delivery': WorkIcon,
  'hand over': GiveIcon,
  'give out': GiveIcon,
  start: GiveIcon,
  receive: ReceiveIcon,
  'mark done': ReceiveIcon,
  'record return': ReceiveIcon,
  reassign: ReassignIcon,
  cancel: CancelIcon,
  'cancel work': CancelIcon,
  deliver: DeliverIcon,
  undo: UndoIcon,
};

export const getActionIcon = (label) => {
  const Icon = ICONS_BY_LABEL[String(label || '').trim().toLowerCase()];
  return Icon ? <Icon /> : null;
};
