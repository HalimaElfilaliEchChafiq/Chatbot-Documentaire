"""
Lancement de l'API avec Waitress (stable sur Windows)
"""
from waitress import serve
from api import app

if __name__ == "__main__":
    print("="*60)
    print(" 🚀 API Python Chatbot - Mode Production Windows")
    print("="*60)
    print()
    print(" 📍 Serveur : http://0.0.0.0:8000")
    print(" 🔧 Serveur : Waitress (optimisé Windows)")
    print()
    print(" Appuyez sur Ctrl+C pour arrêter")
    print("="*60)
    print()
    
    # Waitress est stable sur Windows
    serve(
        app,
        host='0.0.0.0',
        port=8000,
        threads=4,
        channel_timeout=120,
        cleanup_interval=30,
        asyncore_use_poll=True
    )
