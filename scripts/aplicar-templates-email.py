#!/usr/bin/env python3
"""Aplica os templates de e-mail pt-BR (supabase/templates/) no Supabase Auth.

ATENÇÃO: no plano free, isto só funciona DEPOIS do SMTP próprio configurado
(o Supabase bloqueia editar template usando o provedor padrão). Ver
docs/email-e-smtp.md.

Uso:
  python3 scripts/aplicar-templates-email.py [--dry-run]

Aplica via Management API (PATCH /v1/projects/{ref}/config/auth) usando o
helper local do conector Supabase, que injeta a credencial por surrogate —
nenhum segredo passa por este script, pelo repo ou pela linha de comando.
Depois relê a config e confere assunto + presença do link em cada template.
"""
import argparse
import json
import pathlib
import subprocess
import sys

REF = "wkeychngjcotkplkzwbq"
HELPER = pathlib.Path.home() / "workspace/custom-connectors/custom.supabase/bin/supabase.py"
TEMPLATES = pathlib.Path(__file__).resolve().parent.parent / "supabase" / "templates"

# campo da API -> (arquivo, assunto pt-BR)
MAPA = {
    "confirmation": ("confirmation.html", "Confirme seu e-mail · Finanças da Família"),
    "recovery": ("recovery.html", "Redefina sua senha · Finanças da Família"),
    "invite": ("invite.html", "Você foi convidado · Finanças da Família"),
    "magic_link": ("magic_link.html", "Seu link de entrada · Finanças da Família"),
    "email_change": ("email_change.html", "Confirme seu novo e-mail · Finanças da Família"),
}


def helper(*args: str) -> dict:
    saida = subprocess.run(
        [sys.executable, str(HELPER), *args], capture_output=True, text=True, timeout=60
    )
    try:
        dados = json.loads(saida.stdout)
    except json.JSONDecodeError:
        raise SystemExit(f"Helper não retornou JSON (código {saida.returncode}).")
    if "http_error" in dados:
        corpo = str(dados.get("body", ""))[:600]
        if "entitlement_required" in corpo or "default email provider" in corpo:
            raise SystemExit(
                "Bloqueado pelo plano: no free tier com o provedor de e-mail padrão do "
                "Supabase, os templates não podem ser alterados. Configure o SMTP próprio "
                "primeiro (docs/email-e-smtp.md) e rode este script de novo — aí ele aplica."
            )
        raise SystemExit(f"Management API recusou: HTTP {dados['http_error']} {corpo}")
    return dados


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dry-run", action="store_true", help="só mostra o que seria aplicado")
    args = parser.parse_args()

    payload: dict[str, str] = {}
    for campo, (arquivo, assunto) in MAPA.items():
        html = (TEMPLATES / arquivo).read_text(encoding="utf-8")
        assert "{{ .ConfirmationURL }}" in html, f"{arquivo} sem link de confirmação"
        payload[f"mailer_subjects_{campo}"] = assunto
        payload[f"mailer_templates_{campo}_content"] = html

    if args.dry_run:
        for campo, (arquivo, assunto) in MAPA.items():
            print(f"{campo}: {arquivo} -> assunto {assunto!r}")
        return

    helper("patch", f"/v1/projects/{REF}/config/auth", json.dumps(payload))
    config = helper("get", f"/v1/projects/{REF}/config/auth")
    ok = True
    for campo, (_, assunto) in MAPA.items():
        confere_assunto = config.get(f"mailer_subjects_{campo}") == assunto
        confere_html = "{{ .ConfirmationURL }}" in (config.get(f"mailer_templates_{campo}_content") or "")
        print(f"{campo}: assunto={'ok' if confere_assunto else 'DIFERE'} link={'ok' if confere_html else 'AUSENTE'}")
        ok = ok and confere_assunto and confere_html
    if not ok:
        raise SystemExit("Verificação pós-aplicação falhou; confira a config no Dashboard.")
    print("Templates aplicados e verificados.")


if __name__ == "__main__":
    main()
