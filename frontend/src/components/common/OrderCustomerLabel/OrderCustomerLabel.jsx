/**
 * Names an order the way people talk about it - by its customer: the
 * customer's name first and bold, then the phone number (to tell two
 * "John Doe"s apart) and the order number, smaller. An order without a
 * customer name falls back to its order number as the main label.
 *
 * @param {Object} props
 * @param {string|null} [props.name] - customer name
 * @param {string|null} [props.phone] - customer phone number
 * @param {string|null} [props.orderNumber]
 * @param {'inline'|'stacked'} [props.layout] - one wrapping line, or the name above the details
 * @param {'sm'|'md'|'lg'} [props.size] - size of the main label
 * @param {boolean} [props.showPhone] - default true
 * @param {boolean} [props.showOrder] - default true
 * @param {'span'|'p'|'div'|'h1'|'h2'|'h3'} [props.as] - element of the main label (stacked) / the whole label (inline)
 * @param {string} [props.className]
 */
const SIZES = {
  sm: { main: 'text-sm', meta: 'text-xs' },
  md: { main: 'text-base', meta: 'text-sm' },
  lg: { main: 'text-xl', meta: 'text-sm' },
};

const OrderCustomerLabel = ({
  name,
  phone,
  orderNumber,
  layout = 'inline',
  size = 'sm',
  showPhone = true,
  showOrder = true,
  as: Tag = 'span',
  className = '',
}) => {
  const sizes = SIZES[size] || SIZES.sm;
  const customer = (name || '').trim();
  const order = orderNumber ? <>Order <span className="font-mono">{orderNumber}</span></> : null;
  // No customer name: the order number is the label.
  const main = customer || (order ? <>Order <span className="font-mono">{orderNumber}</span></> : '—');
  const details = [
    showPhone && customer && phone ? <span key="phone" className="tabular-nums">{phone}</span> : null,
    showOrder && customer && order ? <span key="order">{order}</span> : null,
  ].filter(Boolean);

  const withDots = details.map((part, index) => (
    <span key={part.key}>{index > 0 && <span aria-hidden="true"> · </span>}{part}</span>
  ));

  if (layout === 'stacked') {
    // A span wrapper keeps it valid inside buttons and links; block tags get a div.
    const Wrapper = Tag === 'span' ? 'span' : 'div';
    return (
      <Wrapper className={`block min-w-0 ${className}`}>
        <Tag className={`block break-words font-semibold text-gray-900 ${sizes.main}`}>{main}</Tag>
        {details.length > 0 && <span className={`block break-words text-gray-500 ${sizes.meta}`}>{withDots}</span>}
      </Wrapper>
    );
  }

  return (
    <Tag className={`min-w-0 break-words ${className}`}>
      <span className={`font-semibold text-gray-900 ${sizes.main}`}>{main}</span>
      {details.length > 0 && (
        <span className={`font-normal text-gray-500 ${sizes.meta}`}>
          <span aria-hidden="true"> · </span>
          {withDots}
        </span>
      )}
    </Tag>
  );
};

/**
 * The same as plain text, for titles, messages and toasts:
 * "John Doe (Order 1023)" or "Order 1023".
 */
export const orderCustomerText = ({ name, orderNumber }) => {
  const customer = (name || '').trim();
  if (customer && orderNumber) return `${customer} (Order ${orderNumber})`;
  return customer || (orderNumber ? `Order ${orderNumber}` : '');
};

export default OrderCustomerLabel;
