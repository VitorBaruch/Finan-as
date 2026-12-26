#!/usr/bin/env python3
"""Configura o SMTP próprio do Supabase Auth (Brevo ou Resend) sem expor a chave.

A chave é pedida com getpass (não aparece na tela, não vai para o histórico
do terminal, não é argumento de comando e não é gravada em arquivo). Ela só
existe na memória deste processo e na config do Supabase. A resposta da API
é filtrada: nunca imprimimos a config inteira (ela ecoaria a senha).

Exemplos (passo a passo completo em docs/email-e-smtp.md):

  # Brevo, sem domínio próprio (remetente verificado; ver limites no doc)
  python3 scripts/configurar-smtp.py --provedor brevo \\
      --remetente-email SEU_EMAIL_VERIFICADO_NO_BREVO \\
      --smtp-usuario LOGIN_SMTP_MOSTRADO_NO_BREVO

  # Resend, com domínio verificado
  python3 scripts/configurar-smtp.py --provedor resend \\
      --remetente-email nao-responda@SEU_DOMINIO

  # Conferir sem aplicar nada (não pede chave)
  python3 scripts/configurar-smtp.py --provedor brevo --dry-run \\
      --remetente-email voce@exemplo.com --smtp-usuario login@exemplo.com

Depois de aplicar, rode também: python3 scripts/aplicar-templates-email.py
(ou passe --aplicar-templates aqui). No plano free os templates pt-BR só
podem ser gravados depois que o SMTP próprio existe.
"""
import argparse
import contextlib
import getpass
import importlib.util
import io
import json
import pathlib
import re
import subprocess
import sys

REF = "wkeychngjcotkplkzwbq"
HELPER = pathlib.Path.home() / "workspace/custom-connectors/custom.supabase/bin/supabase.py"

PROVEDORES = {
    "brevo": {"smtp_host": "smtp-relay.brevo.com", "smtp_port": 587},
    "resend": {"smtp_host": "smtp.resend.com", "smtp_port": 465},
}


def chamar_helper(metodo: str, caminho: str, corpo: dict | None = None) -> dict:
    """Chama o helper em processo (a chave nunca vira argumento) e filtra a saída."""
    spec = importlib.util.spec_from_file_location("supabase_helper", HELPER)
    modulo = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(modulo)
    buffer = io.StringIO()
    try:
        with contextlib.redirect_stdout(buffer):
            modulo.call(metodo, caminho, corpo)
    except SystemExit:
        pass
    try:
        dados = json.loads(buffer.getvalue())
    except json.JSONDecodeError:
        raise SystemExit("Helper não retornou JSON; nada foi confirmado.")
    if "http_error" in dados:
        raise SystemExit(f"Management API recusou: HTTP {dados['http_error']} {str(dados.get('body', ''))[:400]}")
    return dados


def main() -> None:
    parser = argparse.ArgumentParser(description="Configura SMTP próprio no Supabase Auth.")
    parser.add_argument("--provedor", choices=sorted(PROVEDORES), required=True)
    parser.add_argument("--remetente-email", required=True, help="endereço que aparece como remetente")
    parser.add_argument("--remetente-nome", default="Finanças da Família")
    parser.add_argument("--smtp-usuario", help="Brevo: login SMTP mostrado na aba SMTP. Resend: fixo 'resend'.")
    parser.add_argument("--limite-hora", type=int, default=30, help="rate_limit_email_sent (padrão 30/h)")
    parser.add_argument("--aplicar-templates", action="store_true", help="aplica os templates pt-BR em seguida")
    parser.add_argument("--dry-run", action="store_true", help="mostra a config (sem chave) e não aplica")
    args = parser.parse_args()

    if not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", args.remetente_email):
        raise SystemExit("--remetente-email não parece um e-mail válido.")
    usuario = "resend" if args.provedor == "resend" else args.smtp_usuario
    if not usuario:
        raise SystemExit("Brevo exige --smtp-usuario (o login da aba SMTP & API > SMTP, ex.: algo@smtp-brevo.com).")
    if args.provedor == "resend" and args.remetente_email.endswith("@resend.dev"):
        print("AVISO: onboarding@resend.dev só entrega para o e-mail da sua conta Resend (teste).")
        print("Para usuários de verdade é preciso domínio verificado no Resend.")
    if args.provedor == "brevo" and re.search(r"@(gmail|hotmail|outlook|yahoo)\.", args.remetente_email):
        print("AVISO: remetente de provedor gratuito não pode ser autenticado; o Brevo troca")
        print("o domínio por @brevosend.com na entrega (funciona, mas fica feio). Ver doc.")

    payload = {
        **PROVEDORES[args.provedor],
        "smtp_user": usuario,
        "smtp_admin_email": args.remetente_email,
        "smtp_sender_name": args.remetente_nome,
        "rate_limit_email_sent": args.limite_hora,
    }
    if args.dry_run:
        print(json.dumps({**payload, "smtp_pass": "<pedida com getpass, nunca exibida>"}, indent=2, ensure_ascii=False))
        print("Dry-run: nada aplicado.")
        return

    rotulo = "chave SMTP do Brevo" if args.provedor == "brevo" else "API key do Resend"
    chave = getpass.getpass(f"Cole a {rotulo} (não aparece na tela): ").strip()
    if not chave:
        raise SystemExit("Chave vazia; nada aplicado.")
    payload["smtp_pass"] = chave

    chamar_helper("PATCH", f"/v1/projects/{REF}/config/auth", payload)
    config = chamar_helper("GET", f"/v1/projects/{REF}/config/auth")
    print("SMTP aplicado e relido da config:")
    print(f"  host={config.get('smtp_host')} porta={config.get('smtp_port')}")
    print(f"  remetente={config.get('smtp_sender_name')} <{config.get('smtp_admin_email')}>")
    print(f"  limite de e-mails/hora={config.get('rate_limit_email_sent')}")
    print(f"  senha SMTP gravada: {'sim' if config.get('smtp_pass') else 'NÃO (verifique)'}")

    if args.aplicar_templates:
        script = pathlib.Path(__file__).resolve().parent / "aplicar-templates-email.py"
        resultado = subprocess.run([sys.executable, str(script)], timeout=120)
        if resultado.returncode != 0:
            raise SystemExit("SMTP ok, mas os templates falharam; rode scripts/aplicar-templates-email.py de novo.")


if __name__ == "__main__":
    main()
