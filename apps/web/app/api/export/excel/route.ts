import { NextRequest, NextResponse } from 'next/server';
export const runtime = 'edge';

export async function POST(req: NextRequest) {
  try {
    const response = await fetch("http://127.0.0.1:8000/export/excel", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: await req.text(),
    });

    if (!response.ok) return NextResponse.json({ error: "Erreur Python" }, { status: response.status });

    return new NextResponse(response.body, {
      status: 200,
      headers: { 
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": "attachment; filename=rapport.xlsx"
      },
    });
  } catch (error) {
    return NextResponse.json({ error: "Erreur Proxy Excel" }, { status: 500 });
  }
}
