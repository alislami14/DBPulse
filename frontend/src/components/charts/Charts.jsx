import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';

const tooltipStyle = {
  backgroundColor: 'var(--bg-surface)',
  borderColor: 'var(--border-strong)',
  borderRadius: '10px',
  fontSize: '12px',
  color: 'var(--text-primary)',
  fontFamily: 'var(--font-mono)',
};

const axisTickStyle = {
  fill: 'var(--text-secondary)',
  fontSize: 11,
  fontFamily: 'JetBrains Mono, ui-monospace, monospace',
};

function ChartCard({ title, subtitle, children, empty, emptyText }) {
  return (
    <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-[22px] shadow-[var(--shadow-card)]">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
        <h2 className="font-display text-[17px] font-semibold text-[var(--text-primary)]">{title}</h2>
        {subtitle && <span className="text-xs text-[var(--text-secondary)]">{subtitle}</span>}
      </div>
      {empty ? (
        <div className="h-[220px] flex items-center justify-center text-center text-xs text-[var(--text-secondary)] px-4">
          {emptyText || 'Belum ada riwayat pemeriksaan untuk ditampilkan.'}
        </div>
      ) : (
        <div className="h-[220px] w-full min-w-0">{children}</div>
      )}
    </div>
  );
}

export function MonitoringActivityChart({ data = [] }) {
  return (
    <ChartCard title="Monitoring Activity" empty={data.length === 0}>
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 6, right: 8, left: -16, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="var(--border-color)" vertical={false} />
          <XAxis dataKey="label" tick={axisTickStyle} axisLine={false} tickLine={false} />
          <YAxis tick={axisTickStyle} axisLine={false} tickLine={false} allowDecimals={false} />
          <Tooltip contentStyle={tooltipStyle} />
          <Area type="monotone" dataKey="total" name="Total Checks" stroke="#3ecf8e" fill="#3ecf8e" fillOpacity={0.12} strokeWidth={2.5} />
        </AreaChart>
      </ResponsiveContainer>
    </ChartCard>
  );
}

export function ChecksBarChart({ data = [], title = 'Successful vs Failed Checks' }) {
  return (
    <ChartCard title={title} empty={data.length === 0}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 6, right: 8, left: -16, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="var(--border-color)" vertical={false} />
          <XAxis dataKey="label" tick={axisTickStyle} axisLine={false} tickLine={false} />
          <YAxis tick={axisTickStyle} axisLine={false} tickLine={false} allowDecimals={false} />
          <Tooltip contentStyle={tooltipStyle} />
          <Legend wrapperStyle={{ fontSize: '12px' }} />
          <Bar dataKey="success" name="Berhasil" fill="#3ecf8e" radius={[4, 4, 0, 0]} />
          <Bar dataKey="failed" name="Gagal" fill="#ff7a6b" radius={[4, 4, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </ChartCard>
  );
}

export function ResponseTimeChart({ data = [], dataKey = 'avgResponseMs', title = 'Response Time Trend (ms)', subtitle }) {
  return (
    <ChartCard title={title} subtitle={subtitle} empty={data.length === 0}>
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 6, right: 8, left: -10, bottom: 0 }}>
          <CartesianGrid stroke="var(--border-color)" vertical={false} />
          <XAxis dataKey="label" tick={axisTickStyle} axisLine={false} tickLine={false} />
          <YAxis tick={axisTickStyle} axisLine={false} tickLine={false} />
          <Tooltip contentStyle={tooltipStyle} />
          <Area
            type="monotone"
            dataKey={dataKey}
            name="Response (ms)"
            stroke="#f5b84b"
            fill="#f5b84b"
            fillOpacity={0.1}
            strokeWidth={2.5}
            dot={{ r: 3, fill: '#f5b84b', strokeWidth: 0 }}
            activeDot={{ r: 5, fill: '#f5b84b' }}
          />
        </AreaChart>
      </ResponsiveContainer>
    </ChartCard>
  );
}

export function HealthDistributionChart({ data = [] }) {
  return (
    <ChartCard title="Project Health Distribution" empty={data.length === 0} emptyText="Belum ada proyek terdaftar.">
      <ResponsiveContainer width="100%" height="100%">
        <PieChart>
          <Pie data={data} dataKey="value" nameKey="name" innerRadius={54} outerRadius={80} paddingAngle={3} stroke="none">
            {data.map((entry) => (
              <Cell key={entry.name} fill={entry.color} />
            ))}
          </Pie>
          <Tooltip contentStyle={tooltipStyle} />
          <Legend wrapperStyle={{ fontSize: '12px' }} />
        </PieChart>
      </ResponsiveContainer>
    </ChartCard>
  );
}
