# Análise retrospectiva de parâmetros — 2026-12-23

Sessão: `b66953b1a6b24a13bd9bb796860d465a`. Estratégia `TV_BAR_UP_DOWN@1`; contrato `SECONDARY_SIGNALS@3`.

## Método

162 configurações × 3 janelas = 486 simulações, mais 9 cenários de sensibilidade. A simulação do processamento salvo foi reproduzida com resumo integralmente idêntico antes da comparação. Nenhum processamento foi cadastrado ou alterado na API.

Grade fixada antes da execução: tendência ligada/desligada; confirmações 1/2/3; corpo mínimo 0/0,25/0,5; pausa 0/3/12; perda diária 0,5%/1%/2%. Corpo e pausa iguais a zero desativam os respectivos filtros. Contexto fixo em 20.

Condições fixas: caixa 10.000 USDT; taxa 0,1%; slippage 5 bps; alocação 95%; mínimo 5 USDT; manter posição; principal 1h; secundário 5m; aquecimento de 240 principais, equivalente a 2.880 secundários. Fonte integral: 285 principais e 3.420 secundários. Restam apenas 45 horas após aquecimento.

Cada recorte reinicia a carteira e usa a história anterior como aquecimento. O último recorte eleva a porta de aquecimento para 271 principais; os indicadores continuam utilizando história anterior. Lucros dos recortes não devem ser somados para reproduzir o resultado contínuo.

São dados já examinados: a divisão 70/30 é retrospectiva, sem validação independente fora da amostra. Desempate da seleção no primeiro recorte: menor drawdown, depois primeira configuração da grade. Três configurações empatam no maior lucro do primeiro recorte; isso não demonstra superioridade única.

## Melhor resultado da grade

Configuração 15: tendência desativada; confirmação ativada com 1; corpo ativado em 0,25; pausa ativada em 12 secundários; perda diária 0,5%. Demais condições preservadas.

| Métrica            | Configuração anterior | Melhor da grade |
| ------------------ | --------------------: | --------------: |
| Lucro líquido USDT |                119.61 |          442.16 |
| Retorno            |               1.1961% |         4.4216% |
| Drawdown máximo    |               1.5277% |         1.2626% |
| Trades encerrados  |                     5 |               4 |

Taxas da melhor configuração: 77,868890992303395 USDT, já incluídas no lucro. Posição final zero. A perda diária de 0,5% não limita o drawdown total: as saídas aguardam a abertura principal e sofrem variações e custos.

| Janela       | Início                  | Fim                     | Lucro líquido USDT |
| ------------ | ----------------------- | ----------------------- | -----------------: |
| full         | 2026-11-21 13:00:00 UTC | 2026-11-23 09:59:59 UTC |           442.1583 |
| calibration  | 2026-11-21 13:00:00 UTC | 2026-11-22 19:59:59 UTC |           363.1323 |
| verification | 2026-11-22 20:00:00 UTC | 2026-11-23 09:59:59 UTC |            71.9440 |

## Sensibilidade — uma mudança por vez

| Campo                       | Valor | Lucro líquido USDT |
| --------------------------- | ----- | -----------------: |
| cooldown_bars               | 9     |           163.5126 |
| cooldown_bars               | 15    |           442.1583 |
| min_body_ratio              | 0.20  |           219.6277 |
| min_body_ratio              | 0.30  |           188.0309 |
| confirmations               | 2     |           219.3348 |
| daily_loss_pct              | 0.4   |           442.1583 |
| daily_loss_pct              | 0.6   |           442.1583 |
| fee_and_slippage_multiplier | 1.5   |           382.7750 |
| fee_and_slippage_multiplier | 2     |           169.0847 |

A configuração é sensível: reduzir a pausa de 12 para 9 derruba o lucro para 163,51 USDT; alterar o corpo mínimo para 0,30 reduz para 188,03 USDT. Os cenários próximos testados permaneceram positivos; isso não garante robustez futura. O custo 2× significa taxa de 0,2% e slippage de 10 bps simultaneamente.

## Reprodutibilidade

Resultados completos em [results.json](results.json); eventos e livro da melhor configuração em [best-replay.json](best-replay.json). A referência identifica os hashes dos dois datasets e a versão do motor. Conferidos: todas as execuções ocorrem após seus sinais e nas aberturas principais de hora cheia.

Com API local disponível, a partir de candlelab-web:

```bash
../candlelab-api/.venv/bin/python docs/analise_parametros_2026-12-23/compare.py
../candlelab-api/.venv/bin/python docs/analise_parametros_2026-12-23/sensitivity.py
```

Os scripts apenas fazem GET e simulações em memória; gravam snapshots e resultados nesta pasta. A análise aponta o maior resultado da grade especificada, sem alegar máximo global ou promessa de lucro.
