import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

type ResourcePoint = { hour: string; electricity_kwh: number; water_liters: number };

export default function ResourceChart({ data }: { data: ResourcePoint[] }) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <AreaChart data={data}>
        <defs>
          <linearGradient id="energyFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#62e6b4" stopOpacity={0.35} />
            <stop offset="100%" stopColor="#62e6b4" stopOpacity={0} />
          </linearGradient>
        </defs>
        <CartesianGrid stroke="var(--grid)" strokeDasharray="3 5" vertical={false} />
        <XAxis dataKey="hour" tick={{ fill: "var(--muted)", fontSize: 10 }} interval={11} />
        <YAxis tick={{ fill: "var(--muted)", fontSize: 10 }} />
        <Tooltip contentStyle={{ background: "var(--tooltip)", border: "1px solid var(--line)", borderRadius: 12 }} />
        <Area type="monotone" dataKey="electricity_kwh" stroke="#62e6b4" strokeWidth={2.5} fill="url(#energyFill)" isAnimationActive />
      </AreaChart>
    </ResponsiveContainer>
  );
}
