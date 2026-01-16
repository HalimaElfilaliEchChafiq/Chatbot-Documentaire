import { NextRequest, NextResponse } from 'next/server';

export const runtime = 'edge';

export async function POST(req: NextRequest) {
  try {
    // 1. URL du Backend Python (Route spécifique transcription)
    const PYTHON_API_URL = "http://127.0.0.1:8000/transcribe";

    // 2. Récupération du Content-Type (nécessaire pour le boundary du FormData)
    const contentType = req.headers.get("content-type") || "";

    // 3. On récupère le corps brut (le fichier audio)
    const body = await req.blob();

    // 4. Envoi au Python
    const response = await fetch(PYTHON_API_URL, {
      method: "POST",
      headers: {
        "Content-Type": contentType,
      },
      body: body,
    });

    // 5. Gestion de la réponse
    if (!response.ok) {
        const errorText = await response.text();
        console.error("❌ Erreur Python Transcribe:", errorText);
        return NextResponse.json({ error: errorText }, { status: response.status });
    }

    const data = await response.json();
    return NextResponse.json(data);

  } catch (error: any) {
    console.error("🔥 Erreur Proxy Transcribe:", error);
    return NextResponse.json(
      { error: "Erreur de connexion au serveur de transcription" },
      { status: 500 }
    );
  }
}
