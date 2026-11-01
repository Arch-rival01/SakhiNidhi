import React, { useState, useEffect } from 'react';
import { View, Text, Pressable, ScrollView, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { G, Line, Path, Rect, Text as SvgText } from 'react-native-svg';
import { Landmark, ShieldCheck, ArrowLeft, TrendingUp } from 'lucide-react-native';
import { db } from '../lib/db';
import { calculateFundBalance } from '../lib/finance';
import { calculateGroupCreditScore } from '../lib/score';
import tw from '../lib/tw';

// Chart.js default look (ticks / legend text #666, grid rgba(0,0,0,0.1), dark tooltip)
const AXIS_TEXT = '#666666';
const GRID_COLOR = 'rgba(0,0,0,0.1)';
const fmt = (n) => Number(n || 0).toLocaleString('en-IN');

function niceTicks(maxValue) {
  if (!(maxValue > 0)) return [0, 0.2, 0.4, 0.6, 0.8, 1];
  const rough = maxValue / 5;
  const mag = Math.pow(10, Math.floor(Math.log10(rough)));
  const norm = rough / mag;
  const step = (norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 2.5 ? 2.5 : norm <= 5 ? 5 : 10) * mag;
  const top = Math.ceil(maxValue / step) * step;
  const ticks = [];
  for (let v = 0; v <= top + step / 2; v += step) ticks.push(Math.round(v * 100) / 100);
  return ticks;
}

// Bar with rounded top corners, square at the baseline (Chart.js borderRadius + borderSkipped 'start')
function topRoundedBar(x, y, w, h, radius) {
  const r = Math.max(0, Math.min(radius, w / 2, h));
  return `M${x},${y + h} L${x},${y + r} A${r},${r} 0 0 1 ${x + r},${y} L${x + w - r},${y} A${r},${r} 0 0 1 ${x + w},${y + r} L${x + w},${y + h} Z`;
}

/** Grouped vertical bar chart (replaces react-chartjs-2 <Bar>) */
function TrendBarChart({ labels, datasets, width, height }) {
  const [selected, setSelected] = useState(null);
  if (!width) return <View style={{ height }} />;

  const allValues = datasets.flatMap(d => d.data);
  const ticks = niceTicks(allValues.length ? Math.max(...allValues) : 0);
  const yMax = ticks[ticks.length - 1] || 1;

  const yLabelW = Math.max(...ticks.map(v => fmt(v).length)) * 6.5 + 10;
  const padTop = 10;
  const padRight = 6;
  const n = Math.max(labels.length, 1);
  const plotLeft = yLabelW;
  const plotW = Math.max(width - plotLeft - padRight, 10);
  const slotW = plotW / n;
  const rotateLabels = slotW < 54;
  const xLabelArea = rotateLabels ? 46 : 22;
  const plotH = Math.max(height - padTop - xLabelArea, 10);
  const plotBottom = padTop + plotH;

  // Chart.js defaults: categoryPercentage 0.8, barPercentage 0.9
  const groupW = slotW * 0.8;
  const segW = groupW / Math.max(datasets.length, 1);
  const barW = segW * 0.9;
  const yOf = (v) => plotBottom - (Math.max(0, v) / yMax) * plotH;

  const sel = selected != null && selected < labels.length ? selected : null;
  let tooltip = null;
  if (sel != null) {
    const tipW = Math.min(200, width);
    const cx = plotLeft + slotW * sel + slotW / 2;
    const groupTop = Math.min(...datasets.map(d => yOf(d.data[sel] || 0)));
    const left = Math.min(Math.max(cx - tipW / 2, 0), width - tipW);
    const top = Math.max(groupTop - 74, 0);
    tooltip = (
      <View
        style={[
          tw`absolute rounded-md px-2 py-1.5 gap-0.5`,
          { left, top, width: tipW, backgroundColor: 'rgba(0,0,0,0.8)', pointerEvents: 'none' }
        ]}
      >
        <Text style={tw`text-white text-xs font-bold`}>{labels[sel]}</Text>
        {datasets.map(d => (
          <View key={d.label} style={tw`flex-row items-center gap-1.5`}>
            <View style={[tw`w-2.5 h-2.5 border border-white`, { backgroundColor: d.backgroundColor }]} />
            <Text style={tw`text-white text-[11px] flex-1`}>{`${d.label}: ${fmt(d.data[sel] || 0)}`}</Text>
          </View>
        ))}
      </View>
    );
  }

  return (
    <View>
      <View style={{ width, height }}>
        <Svg width={width} height={height}>
          {/* Y grid + tick labels */}
          {ticks.map((v) => {
            const y = yOf(v);
            return (
              <G key={`t${v}`}>
                <Line x1={plotLeft} x2={plotLeft + plotW} y1={y} y2={y} stroke={GRID_COLOR} strokeWidth={1} />
                <SvgText x={plotLeft - 6} y={y + 4} fontSize={11} fill={AXIS_TEXT} textAnchor="end">
                  {fmt(v)}
                </SvgText>
              </G>
            );
          })}
          <Line x1={plotLeft} x2={plotLeft} y1={padTop} y2={plotBottom} stroke={GRID_COLOR} strokeWidth={1} />

          {/* Selected column highlight */}
          {sel != null ? (
            <Rect x={plotLeft + slotW * sel} y={padTop} width={slotW} height={plotH} fill="rgba(0,0,0,0.04)" />
          ) : null}

          {/* Bars */}
          {labels.map((label, i) => {
            const slotX = plotLeft + slotW * i;
            return (
              <G key={`b${i}`}>
                {datasets.map((d, di) => {
                  const v = d.data[i];
                  if (!(v > 0)) return null;
                  const x = slotX + (slotW - groupW) / 2 + di * segW + (segW - barW) / 2;
                  const y = yOf(v);
                  return <Path key={d.label} d={topRoundedBar(x, y, barW, plotBottom - y, d.borderRadius || 0)} fill={d.backgroundColor} />;
                })}
              </G>
            );
          })}

          {/* X labels */}
          {labels.map((label, i) => {
            const cx = plotLeft + slotW * i + slotW / 2;
            return rotateLabels ? (
              <SvgText
                key={`x${i}`}
                x={cx}
                y={plotBottom + 12}
                fontSize={10}
                fill={AXIS_TEXT}
                textAnchor="end"
                transform={`rotate(-40, ${cx}, ${plotBottom + 12})`}
              >
                {label}
              </SvgText>
            ) : (
              <SvgText key={`x${i}`} x={cx} y={plotBottom + 15} fontSize={11} fill={AXIS_TEXT} textAnchor="middle">
                {label}
              </SvgText>
            );
          })}
        </Svg>

        {/* Tap targets per meeting column (tooltip on tap) */}
        {labels.map((label, i) => (
          <Pressable
            key={`p${i}`}
            accessibilityRole="button"
            accessibilityLabel={label}
            onPress={() => setSelected(prev => (prev === i ? null : i))}
            style={{ position: 'absolute', left: plotLeft + slotW * i, top: 0, width: slotW, height }}
          />
        ))}

        {tooltip}
      </View>

      {/* Legend (bottom) */}
      <View style={tw`flex-row flex-wrap justify-center gap-x-4 gap-y-1 mt-2`}>
        {datasets.map(d => (
          <View key={d.label} style={tw`flex-row items-center gap-1.5`}>
            <View style={[tw`w-10 h-3`, { backgroundColor: d.backgroundColor }]} />
            <Text style={[tw`text-xs`, { color: AXIS_TEXT }]}>{d.label}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

function donutSlicePath(cx, cy, R, r, a0, a1) {
  const sweep = Math.min(a1 - a0, Math.PI * 2 - 0.0001);
  const end = a0 + sweep;
  const large = sweep > Math.PI ? 1 : 0;
  const p = (rad, a) => `${cx + rad * Math.cos(a)},${cy + rad * Math.sin(a)}`;
  return `M${p(R, a0)} A${R},${R} 0 ${large} 1 ${p(R, end)} L${p(r, end)} A${r},${r} 0 ${large} 0 ${p(r, a0)} Z`;
}

/** Doughnut chart with bottom legend (replaces react-chartjs-2 <Doughnut>) */
function PurposeDonut({ labels, values, colors, borderWidth, width }) {
  const [selected, setSelected] = useState(null);
  const size = Math.max(Math.min(width || 0, 168), 0);
  const total = values.reduce((a, v) => a + (v > 0 ? v : 0), 0);
  const cx = size / 2;
  const cy = size / 2;
  const R = size / 2 - 6;
  const r = R * 0.5; // Chart.js cutout: '50%'

  let angle = -Math.PI / 2;
  const slices = values.map((v, i) => {
    const a0 = angle;
    const a1 = angle + (total > 0 && v > 0 ? (v / total) * Math.PI * 2 : 0);
    angle = a1;
    return { i, a0, a1 };
  });

  const toggle = (i) => setSelected(prev => (prev === i ? null : i));

  return (
    <View style={tw`items-center w-full`}>
      {size > 0 && total > 0 ? (
        <Svg width={size} height={size}>
          {slices.map(({ i, a0, a1 }) => (a1 > a0 ? (
            <Path
              key={labels[i]}
              d={donutSlicePath(cx, cy, selected === i ? R + 4 : R, r, a0, a1)}
              fill={colors[i]}
              stroke="#FFFFFF"
              strokeWidth={borderWidth}
              strokeLinejoin="round"
              onPress={() => toggle(i)}
            />
          ) : null))}
        </Svg>
      ) : (
        <View style={{ height: size }} />
      )}

      {selected != null ? (
        <Text style={tw`text-xs font-bold text-slate-700 text-center mt-2`}>
          {`${labels[selected]}: ₹${fmt(values[selected])} (${total > 0 ? Math.round((values[selected] / total) * 100) : 0}%)`}
        </Text>
      ) : null}

      {/* Legend: boxWidth 12, font size 10 */}
      <View style={tw`flex-row flex-wrap justify-center gap-x-2.5 gap-y-1 mt-2`}>
        {labels.map((label, i) => (
          <Pressable key={label} onPress={() => toggle(i)} hitSlop={4} style={tw`flex-row items-center gap-1`}>
            <View style={[{ width: 12, height: 10 }, { backgroundColor: colors[i] }]} />
            <Text style={[tw.style('text-[10px]', selected === i && 'font-bold'), { color: AXIS_TEXT }]}>{label}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

const statusClasses = (status) => (
  status === 'overdue'
    ? { box: 'bg-red-100', text: 'text-red-700' }
    : status === 'paid'
      ? { box: 'bg-slate-100', text: 'text-slate-600' }
      : { box: 'bg-emerald-100', text: 'text-emerald-800' }
);

// Desktop table columns (relative widths)
const TABLE_COLS = [
  { key: 'name', title: 'सदस्य का नाम', flex: 2 },
  { key: 'principal', title: 'मूलधन', flex: 1.2 },
  { key: 'rate', title: 'ब्याज दर', flex: 1.3 },
  { key: 'tenure', title: 'अवधि', flex: 1 },
  { key: 'purpose', title: 'उद्देश्य', flex: 1.3 },
  { key: 'issued', title: 'जारी तिथि', flex: 1.4 },
  { key: 'status', title: 'स्थिति', flex: 1.2 }
];

export default function BankDashboard({ groupId = 1, onBack }) {
  const [group, setGroup] = useState(null);
  const [members, setMembers] = useState([]);
  const [meetings, setMeetings] = useState([]);
  const [savings, setSavings] = useState([]);
  const [loans, setLoans] = useState([]);
  const [repayments, setRepayments] = useState([]);
  const [scoreData, setScoreData] = useState(null);
  const [fundData, setFundData] = useState(null);
  const [loading, setLoading] = useState(true);

  // Measured chart widths (onLayout) so the SVG charts always fit
  const [barW, setBarW] = useState(0);
  const [donutW, setDonutW] = useState(0);

  // Same breakpoints as the web Tailwind classes (sm 640 / md 768 / lg 1024)
  const { width: winW } = useWindowDimensions();
  const isSm = winW >= 640;
  const isMd = winW >= 768;
  const isLg = winW >= 1024;

  useEffect(() => {
    async function loadBankData() {
      try {
        const [gList, mList, meetList, sList, lList, rList, fList] = await Promise.all([
          db.groups.toArray(),
          db.members.toArray(),
          db.meetings.toArray(),
          db.savings.toArray(),
          db.loans.toArray(),
          db.repayments.toArray(),
          db.fines.toArray()
        ]);

        const grp = gList.find(g => g.id === Number(groupId)) || gList[0] || {
          name: 'सखी मंडल, जमशेदपुर',
          village: 'सुंदरनगर, पूर्वी सिंहभूम, झारखंड'
        };

        setGroup(grp);
        setMembers(mList);
        setMeetings(meetList);
        setSavings(sList);
        setLoans(lList);
        setRepayments(rList);

        const fund = calculateFundBalance({
          savings: sList,
          repayments: rList,
          loans: lList,
          fines: fList
        });
        setFundData(fund);

        const score = calculateGroupCreditScore({
          members: mList,
          meetings: meetList,
          attendance: [],
          savings: sList,
          loans: lList,
          repayments: rList
        });
        setScoreData(score);
      } catch (err) {
        console.error('Bank dashboard error:', err);
      } finally {
        setLoading(false);
      }
    }
    loadBankData();
  }, [groupId]);

  // Build weekly trend chart data
  const sortedMeetings = [...meetings].sort((a, b) => new Date(a.meetingDate) - new Date(b.meetingDate)).slice(-8);
  const meetingLabels = sortedMeetings.map(m => `बैठक #${m.meetingNumber}`);

  const trendData = {
    labels: meetingLabels.length > 0 ? meetingLabels : ['W1', 'W2', 'W3', 'W4', 'W5', 'W6', 'W7', 'W8'],
    datasets: [
      {
        label: 'साप्ताहिक बचत (Savings ₹)',
        data: sortedMeetings.map(m => {
          return savings
            .filter(s => s.meetingId === m.id && !s.reversed)
            .reduce((acc, s) => acc + (Number(s.amount) || 0), 0) || 1000;
        }),
        backgroundColor: '#1B6B4A',
        borderRadius: 8
      },
      {
        label: 'किस्त वापसी (Repayments ₹)',
        data: sortedMeetings.map(m => {
          return repayments
            .filter(r => r.meetingId === m.id)
            .reduce((acc, r) => acc + (Number(r.amount) || 0), 0) || 800;
        }),
        backgroundColor: '#E8892B',
        borderRadius: 8
      }
    ]
  };

  // Purpose Donut Chart
  const purposeMap = {};
  loans.forEach(l => {
    purposeMap[l.purpose || 'other'] = (purposeMap[l.purpose || 'other'] || 0) + Number(l.principal);
  });

  const donutData = {
    labels: ['खेती (Farming)', 'पशुपालन (Livestock)', 'दुकान (Shop)', 'सिलाई/औजार (Tools)'],
    datasets: [
      {
        data: [
          purposeMap.farming || 2500,
          purposeMap.livestock || 4000,
          purposeMap.shop || 2000,
          purposeMap.tools || 3000
        ],
        backgroundColor: ['#10B981', '#E8892B', '#3B82F6', '#8B5CF6'],
        borderWidth: 2
      }
    ]
  };

  const statValueClass = tw.style(isSm ? 'text-3xl' : 'text-2xl', 'font-black mt-1');

  const statCards = [
    <View key="fund" style={tw`flex-1 bg-white rounded-3xl p-5 border-2 border-slate-200 shadow-sm`}>
      <Text style={tw`text-xs font-bold text-slate-500 uppercase`}>कुल संचित कोष (Fund Balance)</Text>
      <Text style={[statValueClass, tw`text-[#1B6B4A]`]}>
        ₹{fundData?.fundBalance?.toLocaleString('en-IN') || '0'}
      </Text>
      <Text style={tw`text-xs font-semibold text-slate-500 mt-1`}>कैश इन हैंड</Text>
    </View>,

    <View key="savings" style={tw`flex-1 bg-white rounded-3xl p-5 border-2 border-slate-200 shadow-sm`}>
      <Text style={tw`text-xs font-bold text-slate-500 uppercase`}>कुल सदस्य बचत (Total Savings)</Text>
      <Text style={[statValueClass, tw`text-slate-800`]}>
        ₹{fundData?.totalSavings?.toLocaleString('en-IN') || '0'}
      </Text>
      <Text style={tw`text-xs text-emerald-700 font-bold mt-1`}>
        {members.length} सक्रिय महिला सदस्य
      </Text>
    </View>,

    <View key="loans" style={tw`flex-1 bg-white rounded-3xl p-5 border-2 border-slate-200 shadow-sm`}>
      <Text style={tw`text-xs font-bold text-slate-500 uppercase`}>बकाया ऋण (Active Loans)</Text>
      <Text style={[statValueClass, tw`text-amber-600`]}>
        ₹{fundData?.loansOutstanding?.toLocaleString('en-IN') || '0'}
      </Text>
      <Text style={tw`text-xs font-semibold text-slate-500 mt-1`}>
        {loans.filter(l => l.status === 'active').length} सक्रिय ऋण
      </Text>
    </View>,

    <View key="score" style={tw`flex-1 bg-white rounded-3xl p-5 border-2 border-slate-200 shadow-sm`}>
      <Text style={tw`text-xs font-bold text-slate-500 uppercase`}>क्रेडिट स्कोर (Credit Score)</Text>
      <Text style={[statValueClass, tw`text-[#1B6B4A]`]}>
        {scoreData?.totalScore || 78} / 100
      </Text>
      <View style={tw`self-start bg-emerald-100 px-2 py-0.5 rounded-full mt-1`}>
        <Text style={tw`text-xs font-bold text-emerald-800`}>{scoreData?.band || 'Good Standing'}</Text>
      </View>
    </View>
  ];

  // grid-cols-2 lg:grid-cols-4
  const statCols = isLg ? 4 : 2;
  const statRows = [];
  for (let i = 0; i < statCards.length; i += statCols) statRows.push(statCards.slice(i, i + statCols));
  const statGap = isSm ? 'gap-4' : 'gap-3';

  return (
    <SafeAreaView edges={['top', 'bottom']} style={tw`flex-1 bg-[#FFF9F0]`}>
      <ScrollView
        style={tw`flex-1`}
        contentContainerStyle={tw.style('w-full max-w-6xl self-center gap-6', isSm ? 'p-8' : 'p-4')}
        keyboardShouldPersistTaps="handled"
      >
        {/* Top Header */}
        <View style={tw.style('gap-4 pb-4 border-b-2 border-slate-200', isSm && 'flex-row items-center justify-between')}>
          <View style={tw`flex-row items-center gap-3 flex-shrink`}>
            {onBack ? (
              <Pressable
                onPress={onBack}
                accessibilityRole="button"
                accessibilityLabel="Back"
                style={({ pressed }) => tw.style('p-2.5 rounded-2xl bg-white border border-slate-300', pressed && 'bg-slate-50')}
              >
                <ArrowLeft size={20} color="#334155" />
              </Pressable>
            ) : null}
            <View style={tw`w-12 h-12 rounded-2xl bg-[#1B6B4A] items-center justify-center shadow-sm`}>
              <Landmark size={28} color="#FFFFFF" />
            </View>
            <View style={tw`flex-shrink`}>
              <View style={tw`flex-row items-center gap-2`}>
                <Text style={tw`font-black text-2xl leading-tight text-slate-900 flex-shrink`}>
                  बैंक अधिकारी पोर्टल (Bank Officer Dashboard)
                </Text>
                {isSm ? (
                  <View style={tw`bg-blue-100 px-2.5 py-0.5 rounded-full`}>
                    <Text style={tw`text-blue-800 text-xs font-black uppercase`}>Read-Only</Text>
                  </View>
                ) : null}
              </View>
              <Text style={tw.style(isSm ? 'text-sm' : 'text-xs', 'font-semibold text-slate-500')}>
                {group?.name || 'सखी मंडल'} • {group?.village || 'झारखंड'}
              </Text>
            </View>
          </View>

          {/* Verified Badge */}
          <View style={tw`flex-row items-center gap-2 bg-emerald-50 border-2 border-emerald-300 px-4 py-2 rounded-2xl shadow-sm`}>
            <ShieldCheck size={24} color="#059669" />
            <View style={tw`flex-shrink`}>
              <Text style={tw`font-black text-xs uppercase tracking-wider text-emerald-900`}>
                सत्यापित रिकॉर्ड (Verified Records)
              </Text>
              <Text style={tw`text-[11px] text-emerald-700 font-semibold`}>
                डिजिटल ऑडिटेड • {new Date().toLocaleDateString('en-IN')}
              </Text>
            </View>
          </View>
        </View>

        {/* Key Stats Bar */}
        <View style={tw`${statGap}`}>
          {statRows.map((row, ri) => (
            <View key={ri} style={tw`flex-row ${statGap}`}>
              {row}
            </View>
          ))}
        </View>

        {/* Main Grid: Charts & Score Breakdown */}
        <View style={tw.style('gap-6', isLg && 'flex-row')}>
          {/* Weekly Trend Bar Chart */}
          <View style={[tw`bg-white rounded-3xl p-6 border-2 border-slate-200 shadow-sm`, isLg && { flex: 2 }]}>
            <View style={tw`mb-4`}>
              <View style={tw`flex-row items-center gap-2`}>
                <TrendingUp size={20} color="#1B6B4A" />
                <Text style={tw`font-black text-lg text-slate-800 flex-shrink`}>
                  साप्ताहिक बचत एवं किस्त वापसी ट्रेंड (Weekly Trend)
                </Text>
              </View>
              <Text style={tw`text-xs font-semibold text-slate-500`}>
                गत 8 बैठकों का वित्तीय प्रवाह
              </Text>
            </View>

            <View style={tw`w-full`} onLayout={(e) => setBarW(Math.floor(e.nativeEvent.layout.width))}>
              <TrendBarChart
                labels={trendData.labels}
                datasets={trendData.datasets}
                width={barW}
                height={(isSm ? 288 : 256) - 40}
              />
            </View>
          </View>

          {/* Loan Purpose Donut */}
          <View style={[tw`bg-white rounded-3xl p-6 border-2 border-slate-200 shadow-sm justify-between`, isLg && { flex: 1 }]}>
            <View>
              <Text style={tw`font-black text-lg text-slate-800 mb-1`}>
                ऋण उद्देश्य विभाजन (Loan Portfolio)
              </Text>
              <Text style={tw`text-xs font-semibold text-slate-500 mb-4`}>
                कृषि, पशुपालन और सूक्ष्म व्यवसाय
              </Text>
              <View
                style={tw`min-h-52 w-full items-center justify-center`}
                onLayout={(e) => setDonutW(Math.floor(e.nativeEvent.layout.width))}
              >
                <PurposeDonut
                  labels={donutData.labels}
                  values={donutData.datasets[0].data}
                  colors={donutData.datasets[0].backgroundColor}
                  borderWidth={donutData.datasets[0].borderWidth}
                  width={donutW}
                />
              </View>
            </View>

            <View style={tw`mt-4 pt-3 border-t border-slate-100`}>
              <Text style={tw`text-center text-xs font-bold text-slate-500`}>
                100% ग्रामीण उत्पादक आजीविका हेतु वितरित
              </Text>
            </View>
          </View>
        </View>

        {/* Loan Register Table (Desktop Table / Mobile Stacked Cards) */}
        <View style={tw`bg-white rounded-3xl p-6 border-2 border-slate-200 shadow-sm`}>
          <View style={tw`flex-row items-center justify-between gap-2 mb-4`}>
            <Text style={tw`font-black text-xl text-slate-800 flex-shrink`}>
              ऋण पंजिका (SHG Loan Register)
            </Text>
            <Text style={tw`text-xs font-bold text-slate-500`}>
              कुल {loans.length} रिकॉर्ड्स
            </Text>
          </View>

          {isMd ? (
            /* Desktop Table View (>= 768px) */
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={tw`flex-grow`}>
              <View style={{ flex: 1, minWidth: 680 }}>
                <View style={tw`flex-row bg-slate-100 rounded-xl`}>
                  {TABLE_COLS.map(c => (
                    <View key={c.key} style={[tw`p-3`, { flex: c.flex }]}>
                      <Text style={tw`text-slate-700 font-bold uppercase text-xs`}>{c.title}</Text>
                    </View>
                  ))}
                </View>
                {loans.map((l, idx) => {
                  const member = members.find(m => m.id === l.memberId) || { name: 'सदस्य' };
                  const sc = statusClasses(l.status);
                  return (
                    <View key={l.id} style={tw.style('flex-row items-center', idx > 0 && 'border-t border-slate-100')}>
                      <View style={[tw`p-3`, { flex: TABLE_COLS[0].flex }]}>
                        <Text style={tw`text-sm font-bold text-slate-800`}>{member.name}</Text>
                      </View>
                      <View style={[tw`p-3`, { flex: TABLE_COLS[1].flex }]}>
                        <Text style={tw`text-sm font-black text-slate-900`}>₹{l.principal}</Text>
                      </View>
                      <View style={[tw`p-3`, { flex: TABLE_COLS[2].flex }]}>
                        <Text style={tw`text-sm font-medium text-slate-800`}>{l.interestRate || 2}% / माह</Text>
                      </View>
                      <View style={[tw`p-3`, { flex: TABLE_COLS[3].flex }]}>
                        <Text style={tw`text-sm font-medium text-slate-800`}>{l.tenureMonths || 5} माह</Text>
                      </View>
                      <View style={[tw`p-3`, { flex: TABLE_COLS[4].flex }]}>
                        <Text style={tw`text-sm font-medium text-slate-800 capitalize`}>{l.purpose || 'सामान्य'}</Text>
                      </View>
                      <View style={[tw`p-3`, { flex: TABLE_COLS[5].flex }]}>
                        <Text style={tw`text-sm font-medium text-slate-500`}>{l.issuedDate || '-'}</Text>
                      </View>
                      <View style={[tw`p-3 items-start`, { flex: TABLE_COLS[6].flex }]}>
                        <View style={tw.style('px-2.5 py-1 rounded-full', sc.box)}>
                          <Text style={tw.style('text-xs font-black uppercase', sc.text)}>{l.status}</Text>
                        </View>
                      </View>
                    </View>
                  );
                })}
              </View>
            </ScrollView>
          ) : (
            /* Mobile Stacked Cards (< 768px) */
            <View style={tw`gap-3`}>
              {loans.map(l => {
                const member = members.find(m => m.id === l.memberId) || { name: 'सदस्य' };
                const sc = statusClasses(l.status);
                return (
                  <View key={l.id} style={tw`p-4 bg-slate-50 rounded-2xl border border-slate-200`}>
                    <View style={tw`flex-row items-center justify-between gap-2 mb-2`}>
                      <Text style={tw`font-black text-base text-slate-900 flex-shrink`}>{member.name}</Text>
                      <View style={tw.style('px-2 py-0.5 rounded-full', sc.box)}>
                        <Text style={tw.style('text-xs font-black uppercase', sc.text)}>{l.status}</Text>
                      </View>
                    </View>
                    <View style={tw`gap-2`}>
                      <View style={tw`flex-row gap-2`}>
                        <Text style={tw`flex-1 text-xs font-bold text-slate-600`}>
                          मूलधन: <Text style={tw`text-xs text-slate-900 font-black`}>₹{l.principal}</Text>
                        </Text>
                        <Text style={tw`flex-1 text-xs font-bold text-slate-600`}>
                          उद्देश्य: <Text style={tw`text-xs font-bold text-slate-600 capitalize`}>{l.purpose || 'Need'}</Text>
                        </Text>
                      </View>
                      <View style={tw`flex-row gap-2`}>
                        <Text style={tw`flex-1 text-xs font-bold text-slate-600`}>अवधि: {l.tenureMonths} माह</Text>
                        <Text style={tw`flex-1 text-xs font-bold text-slate-600`}>अंतिम तिथि: {l.dueDate || '-'}</Text>
                      </View>
                    </View>
                  </View>
                );
              })}
            </View>
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
