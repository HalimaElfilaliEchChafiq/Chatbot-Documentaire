import { NextRequest, NextResponse } from 'next/server';

export const runtime = 'edge'; // Important pour la vitesse

export async function POST(req: NextRequest) {
  try {
    const PYTHON_API_URL = "http://127.0.0.1:8000/chat";

    // 1. On récupère le Content-Type (contient le boundary indispensable pour FormData)
    const contentType = req.headers.get("content-type");

    // 2. On récupère le corps brut (Blob) pour ne rien corrompre
    const body = await req.blob();

    // 3. Envoi au Python
    const response = await fetch(PYTHON_API_URL, {
      method: "POST",
      headers: {
        // On transfère le Content-Type s'il existe (sinon fetch le génère)
        ...(contentType && { "Content-Type": contentType }),
      },
      body: body,
    });

    // 4. Gestion de la réponse
    const data = await response.json();
    
    if (!response.ok) {
        console.error("❌ Erreur Python Chat:", data);
        return NextResponse.json(data, { status: response.status });
    }

    return NextResponse.json(data);

  } catch (error: any) {
    console.error("🔥 Erreur Proxy Chat:", error);
    return NextResponse.json(
      { error: "Erreur de connexion au serveur Python" },
      { status: 500 }
    );
  }
}