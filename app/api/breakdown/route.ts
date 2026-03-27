import { NextRequest, NextResponse } from 'next/server'

export type BreakdownMode = 'study' | 'self_improvement' | 'overview'

export type Section = {
  heading: string
  summary: string
  key_points: string[]
  reader_script: string
}

export type Breakdown = {
  title: string
  sections: Section[]
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json()
    const { text, mode } = body as { text: string; mode: BreakdownMode }

    if (!text || !text.trim()) {
      return NextResponse.json({ error: 'Text is required' }, { status: 400 })
    }

    if (!mode || !['study', 'self_improvement', 'overview'].includes(mode)) {
      return NextResponse.json({ error: 'Valid mode is required' }, { status: 400 })
    }

    const apiKey = process.env.OPENAI_API_KEY
    if (!apiKey) {
      return NextResponse.json({ error: 'OpenAI API key not configured' }, { status: 500 })
    }

    // Build prompt based on mode
    const modeInstructions = {
      study: 'Preserve definitions and cause-effect relationships. Use clear, academic language.',
      self_improvement: 'Make tone performance-driven. Focus on action and improvement. Use imperative statements.',
      overview: 'Provide high-level summaries. Keep explanations concise and accessible.'
    }

    const prompt = `You are an expert study optimizer. Break the following content into structured learning sections.

For each section:
- Create a clear heading.
- Write a short, simple summary (2-3 sentences).
- Extract 3-5 key learning points as an array of strings.
- Generate a reader-optimized script for RSVP reading.

Rules for reader_script:
- Sentences must be 8-14 words average.
- Use short, clear statements.
- Avoid long commas or parentheses.
- Use strong punctuation.
- No bullet symbols.
- No academic fluff.
- Make it easy to comprehend quickly.

Mode: ${mode}
${modeInstructions[mode]}

Content:
${text}

Return STRICT JSON only. No commentary. No markdown. Only valid JSON.
Format:
{
  "title": "string",
  "sections": [
    {
      "heading": "string",
      "summary": "string",
      "key_points": ["string", "string"],
      "reader_script": "string"
    }
  ]
}`

    const response = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${apiKey}`
      },
      body: JSON.stringify({
        model: 'gpt-4o-mini',
        messages: [
          {
            role: 'system',
            content: 'You are a helpful assistant that returns only valid JSON. Never include markdown code blocks or explanations.'
          },
          {
            role: 'user',
            content: prompt
          }
        ],
        temperature: 0.7,
        response_format: { type: 'json_object' }
      })
    })

    if (!response.ok) {
      const errorData = await response.text()
      console.error('OpenAI API error:', errorData)
      return NextResponse.json(
        { error: 'Failed to generate breakdown', details: errorData },
        { status: response.status }
      )
    }

    const data = await response.json()
    const content = data.choices[0]?.message?.content

    if (!content) {
      return NextResponse.json({ error: 'No content returned from API' }, { status: 500 })
    }

    // Parse JSON response
    let breakdown: Breakdown
    try {
      breakdown = JSON.parse(content)
    } catch (parseError) {
      console.error('JSON parse error:', parseError)
      return NextResponse.json({ error: 'Invalid JSON response from API' }, { status: 500 })
    }

    // Validate structure
    if (!breakdown.title || !Array.isArray(breakdown.sections)) {
      return NextResponse.json({ error: 'Invalid breakdown structure' }, { status: 500 })
    }

    return NextResponse.json(breakdown)
  } catch (error) {
    console.error('Breakdown API error:', error)
    return NextResponse.json(
      { error: 'Internal server error', details: error instanceof Error ? error.message : 'Unknown error' },
      { status: 500 }
    )
  }
}



