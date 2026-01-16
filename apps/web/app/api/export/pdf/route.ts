import { NextRequest, NextResponse } from 'next/server';
export const runtime = 'edge';

export async function POST(req: NextRequest) {
  try {
    const response = await fetch("http://127.0.0.1:8000/export/pdf", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: await req.text(), // On passe le JSON tel quel
    });
    
    if (!response.ok) return NextResponse.json({ error: "Erreur Python" }, { status: response.status });

    // On renvoie le binaire (PDF)
    return new NextResponse(response.body, {
      status: 200,
      headers: { 
        "Content-Type": "application/pdf",
        "Content-Disposition": "attachment; filename=rapport.pdf"
      },
    });
  } catch (error) {
    return NextResponse.json({ error: "Erreur Proxy PDF" }, { status: 500 });
  }
}
