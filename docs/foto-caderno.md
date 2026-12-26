# Foto do caderno e do cartão de ponto (26/12/2026)

Botão **+ → Foto**: tirar/escolher foto, o app lê no aparelho e deixa
tudo pré-preparado para aprovar. **Nada entra sem aprovar.**

## Como funciona

- OCR no aparelho com **Tesseract.js em português**, carregado só ao
  usar a foto (lazy). Na primeira vez baixa o leitor e o idioma
  (precisa de internet); depois fica em cache. A foto não sai do
  aparelho.
- Pré-processamento: amplia foto pequena, reduz foto enorme, cinza +
  contraste.
- Dois modos, com detecção automática e troca manual:
  - **Lista / caderno**: título com data ("Pagamento dia 30/12") vira
    vencimento; linha nome+valor vira conta a pagar prevista; linha
    com `+` vira receita prevista. Categoria sugerida primeiro pelas
    regras de categorização da casa, depois por palavra-chave
    (água/luz/internet → moradia, carro → transporte), senão "Outras".
  - **Cartão de ponto**: tabela dia/entrada/intervalo/saída vira dias
    editáveis para Meu trabalho, vinculados à empresa atual. Dia já
    lançado aparece marcado e **não duplica**.
- Aprovação linha a linha: incluir/excluir, descrição, valor, data,
  categoria, titular e conta (lista) ou os 4 horários (ponto). Total
  conferido dos incluídos; confirmar embaixo, no alcance do dedão.
- Confiança por linha: leitura fraca, valor ambíguo (2.035 é milhar
  ou decimal?) e horário faltando/fora de ordem destacam a linha.
- Texto bruto lido fica visível e editável, com **Reprocessar**.

## Limite real

Tesseract vai bem em impresso e letra de forma caprichada. **Letra
cursiva livre erra bastante** — por isso a aprovação linha a linha é
obrigatória e o texto bruto pode ser corrigido à mão. O motor fica
atrás da interface `MotorOcr` (`src/ocr/motorOcr.ts`): trocar por um
motor melhor no futuro não mexe no parser (`src/domain/fotoCaderno.ts`)
nem na tela.
