export function Banner({ kind = '', children }) {
  if (!children) return null;
  return <div className={`banner ${kind}`}>{children}</div>;
}

export function Empty({ children }) {
  return <div className="empty card">{children}</div>;
}

export function Stats({ items }) {
  return (
    <div className="stats">
      {items.map((item) => (
        <article className="stat card" key={item.label}>
          <span>{item.label}</span>
          <strong>{item.value}</strong>
        </article>
      ))}
    </div>
  );
}

export function Bars({ points }) {
  const max = Math.max(1, ...points.map((point) => point.value || 0));
  if (!points.length) return <Empty>No chart data for this period.</Empty>;
  return (
    <div className="bars">
      {points.map((point) => (
        <div className="bar" key={point.label}>
          <i style={{ height: `${Math.max(4, (point.value / max) * 100)}%` }} />
          <span>{/^\d{4}-/.test(point.label) ? point.label.slice(2) : point.label}</span>
        </div>
      ))}
    </div>
  );
}

export function Table({ columns, rows, empty }) {
  if (!rows?.length) return <Empty>{empty}</Empty>;
  return (
    <div className="table-wrap card">
      <table>
        <thead>
          <tr>{columns.map((column) => <th key={column.key}>{column.label}</th>)}</tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id || row.key}>
              {columns.map((column) => <td key={column.key}>{column.render ? column.render(row) : row[column.key]}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
