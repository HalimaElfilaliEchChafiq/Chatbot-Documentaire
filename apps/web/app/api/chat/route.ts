import { NextRequest, NextResponse } from 'next/server';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    
    // On regarde ce que le site demande : "chat", "pdf" ou "excel" ?
    const action = body.action || 'chat'; 
    
    console.log(`🤖 Action demandée : ${action}`);

    // On choisit la bonne adresse chez le Cerveau Python
    let pythonUrl = 'http://127.0.0.1:8000/chat';
    if (action === 'pdf') pythonUrl = 'http://127.0.0.1:8000/export/pdf';
    if (action === 'excel') pythonUrl = 'http://127.0.0.1:8000/export/excel';

    // On appelle Python
    const pythonResponse = await fetch(pythonUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body) // On transmet tout (question, réponse, sources)
    });

    // Si c'est un fichier (PDF/Excel), on le renvoie directement en "blob" (fichier binaire)
    if (action === 'pdf' || action === 'excel') {
        const blob = await pythonResponse.blob();
        return new NextResponse(blob, {
            headers: {
                'Content-Type': pythonResponse.headers.get('Content-Type') || 'application/octet-stream',
                'Content-Disposition': pythonResponse.headers.get('Content-Disposition') || ''
            }
        });
    }

    // Sinon (Chat), on renvoie le JSON normal
    const data = await pythonResponse.json();
    return NextResponse.json(data);

  } catch (error: any) {
    console.error("Erreur:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}