// Build a small runtime reference from the downloaded Guangzhou CSWD EPW.
// The EPW itself stays under data/weather/ for reproducibility; the frontend
// only needs the monthly/annual summary in src/guangzhouClimate.json.
import fs from 'node:fs'

const input = process.argv[2] ?? 'data/weather/CHN_Guangdong.Guangzhou.592870_CSWD.epw'
const output = process.argv[3] ?? 'src/guangzhouClimate.json'
const lines = fs.readFileSync(input, 'utf8').split(/\r?\n/)
const header = lines[0].split(',')
const rows = lines.slice(8).filter(Boolean).map(line => line.split(','))
const monthly = Array.from({ length: 12 }, () => ({ temp: [], rh: [], ghi: [] }))
for (const row of rows) {
  const month = Number(row[1]) - 1
  if (month < 0 || month > 11) continue
  monthly[month].temp.push(Number(row[6]))
  monthly[month].rh.push(Number(row[8]))
  monthly[month].ghi.push(Number(row[13]))
}
const mean = values => values.reduce((sum, value) => sum + value, 0) / values.length
const allTemp = rows.map(row => Number(row[6]))
const bands = { cold: 0, comfortable: 0, hot: 0 }
for (const value of allTemp) {
  if (value < 18) bands.cold++
  else if (value > 26) bands.hot++
  else bands.comfortable++
}
const result = {
  city: header[1],
  province: header[2],
  country: header[3],
  station: header[5],
  latitude: Number(header[6]),
  longitude: Number(header[7]),
  timezone: Number(header[8]),
  source: 'CSWD',
  hours: rows.length,
  annual: {
    meanTemp: Number(mean(allTemp).toFixed(2)),
    minTemp: Math.min(...allTemp),
    maxTemp: Math.max(...allTemp),
    bandHours: bands,
  },
  monthly: monthly.map((m, index) => ({
    month: index + 1,
    meanTemp: Number(mean(m.temp).toFixed(2)),
    meanRh: Number(mean(m.rh).toFixed(1)),
    meanGhi: Number(mean(m.ghi).toFixed(1)),
  })),
  notes: 'CSWD typical year; bandHours use the current 18–26°C control band and are an outdoor-climate reference, not an indoor comfort guarantee.',
}
fs.writeFileSync(output, JSON.stringify(result, null, 2) + '\n')
console.log(JSON.stringify(result.annual))
console.log('written', output)
