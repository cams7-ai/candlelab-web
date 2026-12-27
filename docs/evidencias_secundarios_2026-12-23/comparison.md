# Comparação controlada dos candles secundários

Plano: `FIXED_ABLATION_70_30@1`.

Após o aquecimento: 45 candles principais; calibração: 31; verificação: 14.

- Recorte retrospectivo de dados já examinados; não é validação independente fora da amostra.
- Carteiras reiniciadas e custos preservados em cada cenário e recorte.
- A linha histórica @2 preserva o aquecimento original e não integra a comparação com janela alinhada.
- Nenhuma configuração é escolhida ou aplicada automaticamente pelo maior lucro.
- Aquecimento usa história anterior ao recorte; períodos da estratégia continuam no intervalo secundário.
- Poucas operações e uma janela curta não comprovam rentabilidade.

O resultado líquido já inclui taxas; não descontá-las novamente.

## Completo

Referência temporal: 2026-11-21T13:00:00.000+00:00 até 2026-11-23T09:59:59.999+00:00.

| Cenário                    |  P&L USDT |  Retorno | Taxas USDT | Trades fechados | Posição final BTC |
| -------------------------- | --------: | -------: | ---------: | --------------: | ----------------: |
| Principal                  |   11.2063 |  0.1121% |    57.1028 |               3 |                 0 |
| Secundário histórico @2    | -190.7287 | -1.9073% |   103.4826 |               5 |          0.151647 |
| Secundário alinhado        | -110.9935 | -1.1099% |    66.2155 |               3 |          0.152879 |
| Sem tendência do principal |  119.6088 |  1.1961% |    96.1400 |               5 |                 0 |
| Sem confirmação de alta    | -216.0562 | -2.1606% |   141.3949 |               7 |          0.151255 |
| Sem corpo mínimo           | -110.9935 | -1.1099% |    66.2155 |               3 |          0.152879 |
| Sem pausa entre entradas   | -110.9935 | -1.1099% |    66.2155 |               3 |          0.152879 |
| Sem filtros adicionais     |   70.6907 |  0.7069% |   154.0476 |               8 |                 0 |

## Calibração retrospectiva

Referência temporal: 2026-11-21T13:00:00.000+00:00 até 2026-11-22T19:59:59.999+00:00.

| Cenário                    |  P&L USDT |  Retorno | Taxas USDT | Trades fechados | Posição final BTC |
| -------------------------- | --------: | -------: | ---------: | --------------: | ----------------: |
| Principal                  |   92.9499 |  0.9295% |    38.0081 |               2 |                 0 |
| Secundário alinhado        |  -18.4045 | -0.1840% |     9.4905 |               0 |          0.156108 |
| Sem tendência do principal |  123.3289 |  1.2333% |    28.7673 |               1 |          0.158325 |
| Sem confirmação de alta    | -100.5051 | -1.0051% |    85.2282 |               4 |          0.154824 |
| Sem corpo mínimo           |  -18.4045 | -0.1840% |     9.4905 |               0 |          0.156108 |
| Sem pausa entre entradas   |  -18.4045 | -0.1840% |     9.4905 |               0 |          0.156108 |
| Sem filtros adicionais     |   71.9053 |  0.7191% |    96.5549 |               5 |                 0 |

## Verificação temporal retrospectiva

Referência temporal: 2026-11-22T20:00:00.000+00:00 até 2026-11-23T09:59:59.999+00:00.

| Cenário                    | P&L USDT |  Retorno | Taxas USDT | Trades fechados | Posição final BTC |
| -------------------------- | -------: | -------: | ---------: | --------------: | ----------------: |
| Principal                  | -80.9911 | -0.8099% |    18.9189 |               1 |                 0 |
| Secundário alinhado        | -78.6280 | -0.7863% |    47.4029 |               2 |           0.15338 |
| Sem tendência do principal |  23.0380 |  0.2304% |    57.1989 |               3 |                 0 |
| Sem confirmação de alta    | -78.6280 | -0.7863% |    47.4029 |               2 |           0.15338 |
| Sem corpo mínimo           | -78.6280 | -0.7863% |    47.4029 |               2 |           0.15338 |
| Sem pausa entre entradas   | -78.6280 | -0.7863% |    47.4029 |               2 |           0.15338 |
| Sem filtros adicionais     |  23.0380 |  0.2304% |    57.1989 |               3 |                 0 |

Configurações, períodos e valores integrais estão em comparison.json.
