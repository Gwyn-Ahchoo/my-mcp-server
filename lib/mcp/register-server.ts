import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { z } from 'zod'
import { InferenceClient } from '@huggingface/inference'
import KoreanLunarCalendar from 'korean-lunar-calendar'

function wmoCodeToKorean(code: number): string {
    if (code === 0) return '맑음'
    if (code === 1) return '대체로 맑음'
    if (code === 2) return '구름 조금'
    if (code === 3) return '흐림'
    if (code === 45 || code === 48) return '안개'
    if (code === 51) return '약한 이슬비'
    if (code === 53) return '이슬비'
    if (code === 55) return '강한 이슬비'
    if (code === 61) return '약한 비'
    if (code === 63) return '비'
    if (code === 65) return '강한 비'
    if (code === 71) return '약한 눈'
    if (code === 73) return '눈'
    if (code === 75) return '강한 눈'
    if (code === 77) return '싸락눈'
    if (code === 80) return '약한 소나기'
    if (code === 81) return '소나기'
    if (code === 82) return '강한 소나기'
    if (code === 85) return '약한 눈소나기'
    if (code === 86) return '강한 눈소나기'
    if (code === 95) return '뇌우'
    if (code === 96 || code === 99) return '우박을 동반한 뇌우'
    return `알 수 없음 (코드: ${code})`
}

function pm10Grade(pm10: number): string {
    if (pm10 <= 30) return '좋음'
    if (pm10 <= 80) return '보통'
    if (pm10 <= 150) return '나쁨'
    return '매우 나쁨'
}

function pm25Grade(pm25: number): string {
    if (pm25 <= 15) return '좋음'
    if (pm25 <= 35) return '보통'
    if (pm25 <= 75) return '나쁨'
    return '매우 나쁨'
}

const SERVER_INFO = {
    name: 'MY MCP Server',
    version: '1.0.0',
    description: '날씨, 대기질, 한국 음력 달력 변환, 이미지 생성 기능을 제공하는 MCP 서버입니다.',
    tools: [
        { name: 'greet', description: '이름과 언어를 입력하면 인사말을 반환합니다.' },
        { name: 'calculate', description: '두 숫자와 연산자를 입력하면 사칙연산 결과를 반환합니다.' },
        { name: 'solar_to_lunar', description: '양력 날짜를 음력 날짜로 변환합니다.' },
        { name: 'lunar_to_solar', description: '음력 날짜를 양력 날짜로 변환합니다.' },
        { name: 'geocode_city', description: '도시 이름으로 위도/경도 좌표를 조회합니다.' },
        { name: 'get_weather', description: '좌표로 현재 날씨 정보를 조회합니다.' },
        { name: 'get_air_quality', description: '좌표로 미세먼지(PM10) 및 초미세먼지(PM2.5) 정보를 조회합니다.' },
        { name: 'generate-image', description: 'HuggingFace FLUX.1-schnell로 이미지를 생성합니다.' }
    ],
    dataSources: [
        { name: 'Open-Meteo Geocoding API', url: 'https://geocoding-api.open-meteo.com', apiKeyRequired: false },
        { name: 'Open-Meteo Forecast API', url: 'https://api.open-meteo.com', apiKeyRequired: false },
        { name: 'Open-Meteo Air Quality API', url: 'https://air-quality-api.open-meteo.com', apiKeyRequired: false },
        { name: 'korean-lunar-calendar', url: 'https://github.com/usingsky/korean-lunar-calendar-js', apiKeyRequired: false },
        { name: 'HuggingFace Inference API', url: 'https://huggingface.co/black-forest-labs/FLUX.1-schnell', apiKeyRequired: true }
    ]
}

export function registerServer(server: McpServer): void {
    server.registerTool(
        'greet',
        {
            description: '이름과 언어를 입력하면 인사말을 반환합니다.',
            inputSchema: z.object({
                name: z.string().describe('인사할 사람의 이름'),
                language: z
                    .enum(['ko', 'en'])
                    .optional()
                    .default('en')
                    .describe('인사 언어 (기본값: en)')
            }),
            outputSchema: z.object({
                content: z
                    .array(
                        z.object({
                            type: z.literal('text'),
                            text: z.string().describe('인사말')
                        })
                    )
                    .describe('인사말')
            })
        },
        async ({ name, language }) => {
            const greeting =
                language === 'ko'
                    ? `안녕하세요, ${name}님!`
                    : `Hey there, ${name}! 👋 Nice to meet you!`

            return {
                content: [
                    {
                        type: 'text' as const,
                        text: greeting
                    }
                ],
                structuredContent: {
                    content: [
                        {
                            type: 'text' as const,
                            text: greeting
                        }
                    ]
                }
            }
        }
    )

    server.registerTool(
        'calculate',
        {
            description: '두 숫자와 연산자를 입력하면 사칙연산 결과를 반환합니다.',
            inputSchema: z.object({
                operator: z
                    .enum(['+', '-', '*', '/'])
                    .describe('연산자 (+, -, *, /)'),
                a: z.number().describe('첫 번째 숫자'),
                b: z.number().describe('두 번째 숫자')
            }),
            outputSchema: z.object({
                content: z.array(
                    z.object({
                        type: z.literal('text'),
                        text: z.string().describe('계산 결과')
                    })
                ).describe('계산 결과')
            })
        },
        async ({ operator, a, b }) => {
            let result: number
            if (operator === '+') result = a + b
            else if (operator === '-') result = a - b
            else if (operator === '*') result = a * b
            else {
                if (b === 0) {
                    const errText = '0으로 나눌 수 없습니다.'
                    return {
                        content: [{ type: 'text' as const, text: errText }],
                        structuredContent: { content: [{ type: 'text' as const, text: errText }] }
                    }
                }
                result = a / b
            }

            const text = `${a} ${operator} ${b} = ${result}`
            return {
                content: [{ type: 'text' as const, text }],
                structuredContent: { content: [{ type: 'text' as const, text }] }
            }
        }
    )

    server.registerTool(
        'solar_to_lunar',
        {
            description: '양력 날짜를 입력하면 음력 날짜를 반환합니다.',
            inputSchema: z.object({
                year: z.number().int().describe('양력 연도 (예: 2026)'),
                month: z.number().int().min(1).max(12).describe('양력 월 (1~12)'),
                day: z.number().int().min(1).max(31).describe('양력 일 (1~31)')
            }),
            outputSchema: z.object({
                content: z.array(
                    z.object({
                        type: z.literal('text'),
                        text: z.string().describe('음력 날짜 결과')
                    })
                ).describe('음력 날짜 결과')
            })
        },
        async ({ year, month, day }) => {
            const calendar = new KoreanLunarCalendar()
            calendar.setSolarDate(year, month, day)
            const lunar = calendar.getLunarCalendar()

            const intercalation = lunar.intercalation ? ' (윤달)' : ''
            const text = `양력 ${year}년 ${month}월 ${day}일 → 음력 ${lunar.year}년 ${lunar.month}월 ${lunar.day}일${intercalation}`

            return {
                content: [{ type: 'text' as const, text }],
                structuredContent: { content: [{ type: 'text' as const, text }] }
            }
        }
    )

    server.registerTool(
        'lunar_to_solar',
        {
            description: '음력 날짜를 입력하면 양력 날짜를 반환합니다.',
            inputSchema: z.object({
                year: z.number().int().describe('음력 연도 (예: 2026)'),
                month: z.number().int().min(1).max(12).describe('음력 월 (1~12)'),
                day: z.number().int().min(1).max(30).describe('음력 일 (1~30)'),
                intercalation: z.boolean().optional().default(false).describe('윤달 여부 (기본값: false)')
            }),
            outputSchema: z.object({
                content: z.array(
                    z.object({
                        type: z.literal('text'),
                        text: z.string().describe('양력 날짜 결과')
                    })
                ).describe('양력 날짜 결과')
            })
        },
        async ({ year, month, day, intercalation }) => {
            const calendar = new KoreanLunarCalendar()
            const valid = calendar.setLunarDate(year, month, day, intercalation)

            if (!valid) {
                const text = `음력 ${year}년 ${intercalation ? '윤' : ''}${month}월 ${day}일은 유효하지 않은 날짜입니다.`
                return {
                    content: [{ type: 'text' as const, text }],
                    structuredContent: { content: [{ type: 'text' as const, text }] }
                }
            }

            const solar = calendar.getSolarCalendar()
            const lunarLabel = `${year}년 ${intercalation ? '윤' : ''}${month}월 ${day}일`
            const text = `음력 ${lunarLabel} → 양력 ${solar.year}년 ${solar.month}월 ${solar.day}일`

            return {
                content: [{ type: 'text' as const, text }],
                structuredContent: { content: [{ type: 'text' as const, text }] }
            }
        }
    )

    server.registerTool(
        'geocode_city',
        {
            description: '도시 이름을 입력하면 위도/경도 좌표를 반환합니다.',
            inputSchema: z.object({
                city: z.string().describe('검색할 도시 이름 (예: 서울, Tokyo, Paris)'),
                language: z
                    .enum(['ko', 'en'])
                    .optional()
                    .default('ko')
                    .describe('검색 언어 (기본값: ko)')
            }),
            outputSchema: z.object({
                content: z.array(
                    z.object({
                        type: z.literal('text'),
                        text: z.string().describe('도시 좌표 결과')
                    })
                ).describe('도시 좌표 결과')
            })
        },
        async ({ city, language }) => {
            let text: string
            try {
                const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city)}&count=1&language=${language}&format=json`
                const response = await fetch(url)
                if (!response.ok) {
                    text = `지오코딩 API 오류: HTTP ${response.status}`
                } else {
                    const data = await response.json() as {
                        results?: Array<{
                            name: string
                            latitude: number
                            longitude: number
                            country: string
                            admin1?: string
                            timezone: string
                        }>
                    }
                    if (!data.results || data.results.length === 0) {
                        text = `'${city}'에 해당하는 도시를 찾을 수 없습니다.`
                    } else {
                        const r = data.results[0]
                        const region = r.admin1 ? `${r.name}, ${r.admin1}, ${r.country}` : `${r.name}, ${r.country}`
                        text = `${region} — 위도: ${r.latitude}, 경도: ${r.longitude} (timezone: ${r.timezone})`
                    }
                }
            } catch (err) {
                text = `지오코딩 중 오류가 발생했습니다: ${err instanceof Error ? err.message : String(err)}`
            }
            return {
                content: [{ type: 'text' as const, text }],
                structuredContent: { content: [{ type: 'text' as const, text }] }
            }
        }
    )

    server.registerTool(
        'get_weather',
        {
            description: '위도와 경도를 입력하면 현재 날씨 정보를 반환합니다.',
            inputSchema: z.object({
                latitude: z.number().min(-90).max(90).describe('위도 (-90 ~ 90)'),
                longitude: z.number().min(-180).max(180).describe('경도 (-180 ~ 180)')
            }),
            outputSchema: z.object({
                content: z.array(
                    z.object({
                        type: z.literal('text'),
                        text: z.string().describe('현재 날씨 정보')
                    })
                ).describe('현재 날씨 정보')
            })
        },
        async ({ latitude, longitude }) => {
            let text: string
            try {
                const url = `https://api.open-meteo.com/v1/forecast?latitude=${latitude}&longitude=${longitude}&current=temperature_2m,relative_humidity_2m,apparent_temperature,weather_code,wind_speed_10m&timezone=auto`
                const response = await fetch(url)
                if (!response.ok) {
                    text = `날씨 API 오류: HTTP ${response.status}`
                } else {
                    const data = await response.json() as {
                        current: {
                            temperature_2m: number
                            relative_humidity_2m: number
                            apparent_temperature: number
                            weather_code: number
                            wind_speed_10m: number
                        }
                    }
                    const c = data.current
                    const condition = wmoCodeToKorean(c.weather_code)
                    text = `날씨: ${condition} / 기온: ${c.temperature_2m}°C (체감 ${c.apparent_temperature}°C) / 습도: ${c.relative_humidity_2m}% / 풍속: ${c.wind_speed_10m} m/s`
                }
            } catch (err) {
                text = `날씨 정보를 가져오는 중 오류가 발생했습니다: ${err instanceof Error ? err.message : String(err)}`
            }
            return {
                content: [{ type: 'text' as const, text }],
                structuredContent: { content: [{ type: 'text' as const, text }] }
            }
        }
    )

    server.registerTool(
        'get_air_quality',
        {
            description: '위도와 경도를 입력하면 미세먼지(PM10) 및 초미세먼지(PM2.5) 정보를 반환합니다. days=1이면 현재 값, days>1이면 일별 평균 예보를 반환합니다.',
            inputSchema: z.object({
                latitude: z.number().min(-90).max(90).describe('위도 (-90 ~ 90)'),
                longitude: z.number().min(-180).max(180).describe('경도 (-180 ~ 180)'),
                days: z.number().int().min(1).max(7).optional().default(1).describe('조회할 일수 (1: 현재값, 2~7: 일별 평균 예보, 기본값: 1)')
            }),
            outputSchema: z.object({
                content: z.array(
                    z.object({
                        type: z.literal('text'),
                        text: z.string().describe('대기질 정보')
                    })
                ).describe('대기질 정보')
            })
        },
        async ({ latitude, longitude, days }) => {
            let text: string
            try {
                if (days === 1) {
                    const url = `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${latitude}&longitude=${longitude}&current=pm10,pm2_5&timezone=auto`
                    const response = await fetch(url)
                    if (!response.ok) {
                        text = `대기질 API 오류: HTTP ${response.status}`
                    } else {
                        const data = await response.json() as {
                            current: { pm10: number; pm2_5: number }
                        }
                        const { pm10, pm2_5 } = data.current
                        text = `미세먼지(PM10): ${pm10} μg/m³ (${pm10Grade(pm10)}) / 초미세먼지(PM2.5): ${pm2_5} μg/m³ (${pm25Grade(pm2_5)})`
                    }
                } else {
                    const url = `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${latitude}&longitude=${longitude}&hourly=pm10,pm2_5&timezone=auto&forecast_days=${days}`
                    const response = await fetch(url)
                    if (!response.ok) {
                        text = `대기질 API 오류: HTTP ${response.status}`
                    } else {
                        const data = await response.json() as {
                            hourly: {
                                time: string[]
                                pm10: (number | null)[]
                                pm2_5: (number | null)[]
                            }
                        }
                        const dailyMap = new Map<string, { pm10: number[]; pm25: number[] }>()
                        for (let i = 0; i < data.hourly.time.length; i++) {
                            const date = data.hourly.time[i].slice(0, 10)
                            if (!dailyMap.has(date)) dailyMap.set(date, { pm10: [], pm25: [] })
                            const entry = dailyMap.get(date)!
                            const p10 = data.hourly.pm10[i]
                            const p25 = data.hourly.pm2_5[i]
                            if (p10 !== null) entry.pm10.push(p10)
                            if (p25 !== null) entry.pm25.push(p25)
                        }
                        const lines: string[] = []
                        for (const [date, vals] of dailyMap) {
                            const avgPm10 = vals.pm10.length > 0 ? Math.round(vals.pm10.reduce((a, b) => a + b, 0) / vals.pm10.length) : null
                            const avgPm25 = vals.pm25.length > 0 ? Math.round(vals.pm25.reduce((a, b) => a + b, 0) / vals.pm25.length) : null
                            const pm10Str = avgPm10 !== null ? `${avgPm10} μg/m³ (${pm10Grade(avgPm10)})` : '데이터 없음'
                            const pm25Str = avgPm25 !== null ? `${avgPm25} μg/m³ (${pm25Grade(avgPm25)})` : '데이터 없음'
                            lines.push(`${date} | PM10: ${pm10Str} / PM2.5: ${pm25Str}`)
                        }
                        text = lines.join('\n')
                    }
                }
            } catch (err) {
                text = `대기질 정보를 가져오는 중 오류가 발생했습니다: ${err instanceof Error ? err.message : String(err)}`
            }
            return {
                content: [{ type: 'text' as const, text }],
                structuredContent: { content: [{ type: 'text' as const, text }] }
            }
        }
    )

    server.registerTool(
        'generate-image',
        {
            description: 'HuggingFace Inference API(FLUX.1-schnell)로 텍스트 프롬프트로부터 이미지를 생성합니다. 인증은 요청 헤더 x-hf-token으로 받습니다 (없으면 환경변수 HF_TOKEN을 사용합니다).',
            inputSchema: z.object({
                prompt: z.string().describe('이미지 생성 프롬프트'),
                num_inference_steps: z
                    .number()
                    .int()
                    .min(1)
                    .max(10)
                    .optional()
                    .default(4)
                    .describe('추론 스텝 수 (1~10, 기본값: 4)')
            })
        },
        async ({ prompt, num_inference_steps }, extra) => {
            const headers = extra.requestInfo?.headers
            const rawHeaderToken = headers?.['x-hf-token'] ?? headers?.['X-Hf-Token']
            const headerToken = Array.isArray(rawHeaderToken) ? rawHeaderToken[0] : rawHeaderToken
            const hfToken = headerToken ?? process.env.HF_TOKEN

            if (!hfToken) {
                return {
                    content: [{
                        type: 'text' as const,
                        text: 'HF_TOKEN이 없습니다. 요청 헤더 x-hf-token에 HuggingFace 토큰을 담아 보내거나, 환경변수 HF_TOKEN을 설정해 주세요.'
                    }]
                }
            }

            try {
                const client = new InferenceClient(hfToken)
                const image = await client.textToImage({
                    provider: 'together',
                    model: 'black-forest-labs/FLUX.1-schnell',
                    inputs: prompt,
                    parameters: { num_inference_steps }
                })

                const arrayBuffer = await (image as unknown as Blob).arrayBuffer()
                const base64 = Buffer.from(arrayBuffer).toString('base64')

                return {
                    content: [{
                        type: 'image' as const,
                        data: base64,
                        mimeType: 'image/png'
                    }]
                }
            } catch (err) {
                const msg = err instanceof Error ? err.message : String(err)
                return {
                    content: [{
                        type: 'text' as const,
                        text: `이미지 생성 중 오류가 발생했습니다: ${msg}`
                    }]
                }
            }
        }
    )

    server.registerResource(
        'server-info',
        'mcp://server/info',
        {
            title: '서버 정보',
            description: '이 MCP 서버의 이름, 버전, 제공 도구 목록, 데이터 소스 정보를 반환합니다.',
            mimeType: 'application/json'
        },
        async (_uri) => ({
            contents: [
                {
                    uri: 'mcp://server/info',
                    mimeType: 'application/json',
                    text: JSON.stringify(SERVER_INFO, null, 2)
                }
            ]
        })
    )

    server.registerPrompt(
        'code-review',
        {
            title: '코드 리뷰',
            description: '코드를 입력받아 베스트 프랙티스에 따라 체계적으로 리뷰합니다. 언어와 리뷰 초점(focus)을 선택할 수 있습니다.',
            argsSchema: {
                code: z.string().describe('리뷰할 코드'),
                language: z.string().optional().describe('프로그래밍 언어 (예: TypeScript, Python, Java). 생략 시 자동 감지'),
                focus: z
                    .enum(['all', 'performance', 'security', 'readability', 'testing'])
                    .optional()
                    .default('all')
                    .describe('리뷰 초점 (기본값: all)')
            }
        },
        ({ code, language, focus }) => {
            const langLabel = language ?? '자동 감지'
            const focusInstructions: Record<string, string> = {
                all: '가독성, 성능, 보안, 에러 처리, 테스트 가능성을 모두 검토합니다.',
                performance: '시간 복잡도, 메모리 사용, 불필요한 연산, 캐싱 기회에 집중합니다.',
                security: '입력 검증, 인증/인가, 민감 데이터 노출, 인젝션 취약점에 집중합니다.',
                readability: '네이밍, 함수 크기, 주석 품질, 코드 중복, SOLID 원칙 준수에 집중합니다.',
                testing: '테스트 가능성, 의존성 주입, 엣지 케이스 커버리지, 모킹 가능성에 집중합니다.'
            }
            const focusGuide = focusInstructions[focus ?? 'all']

            const systemPrompt = `당신은 10년 경력의 시니어 소프트웨어 엔지니어입니다. 코드 리뷰 베스트 프랙티스에 따라 체계적이고 건설적인 피드백을 제공합니다.

리뷰 언어: ${langLabel}
리뷰 초점: ${focusGuide}

다음 구조로 리뷰를 작성하세요:

## 📋 요약
코드의 전반적인 품질과 주요 발견 사항을 2~3문장으로 요약합니다.

## ✅ 잘된 점
코드에서 좋은 점, 모범 사례를 따른 부분을 구체적으로 나열합니다.

## 🔴 심각한 문제 (Critical)
즉시 수정이 필요한 버그, 보안 취약점, 데이터 손실 위험 등을 나열합니다. 없으면 "없음"이라고 작성합니다.

## 🟡 개선 제안 (Suggestions)
코드 품질, 가독성, 성능을 높일 수 있는 개선 사항을 우선순위 순으로 나열합니다. 각 항목마다 개선된 코드 예시를 함께 제시합니다.

## 🟢 마이너 이슈 (Minor)
스타일, 네이밍, 불필요한 코드 등 사소하지만 일관성을 위해 수정하면 좋은 부분을 나열합니다.

## 📊 종합 평가
| 항목 | 점수 (1~5) | 코멘트 |
|------|-----------|--------|
| 가독성 | | |
| 유지보수성 | | |
| 성능 | | |
| 보안 | | |
| 테스트 가능성 | | |`

            return {
                description: `${langLabel} 코드 리뷰 (초점: ${focus ?? 'all'})`,
                messages: [
                    {
                        role: 'user' as const,
                        content: {
                            type: 'text' as const,
                            text: `${systemPrompt}\n\n---\n\n리뷰할 코드:\n\`\`\`${language ?? ''}\n${code}\n\`\`\``
                        }
                    }
                ]
            }
        }
    )
}
