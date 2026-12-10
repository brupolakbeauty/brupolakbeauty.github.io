# Bru Polak · Sistema de gestão

Sistema web (funciona no celular e no computador, e pode ser instalado como app)
para a **Bru Polak – Maquiagem & Lash Design**.

## O que tem
- **Agenda** compartilhada (mês, semana, dia e lista), com cor por profissional e aviso de horário ocupado.
- **Clientes**: endereço com busca por CEP, data de nascimento, telefone/WhatsApp, observações, localização no mapa e histórico.
- **Serviços** com preço e duração (maquiagem, design de sobrancelha, com tintura, com henna, brow lamination, lash lifting).
- **Produtos e custos**: cadastro dos produtos (preço pago e conteúdo da embalagem em ml, g, unidades ou aplicações) e ficha de custo de cada serviço (quanto de cada produto se usa), com custo de material, lucro e margem por serviço.
- **Parceiras**: cadastro, taxa da Bruna por serviço (padrão 20%), cor na agenda, chave Pix e acesso individual; filtro de ativas/inativas e botão para reativar.
- **Orçamentos** em imagem com a marca (profissional, valores separados, deslocamento, data, horário e local), prontos para mandar no WhatsApp.
- **Roteiro do dia** no mapa: ordem dos atendimentos, km e tempo entre eles, aviso de horário apertado e rota completa no Google Maps/Waze.
- **Deslocamento**: valor cobrado da cliente (com cálculo automático por km) e repasse de deslocamento para a parceira.
- **Despesas**: gastos do mês (únicos ou que se repetem todo mês, como aluguel e internet) e compras de equipamento (mala, ring light, pincéis), com o valor do equipamento dividido pelos meses de uso.
- **Taxa da maquininha**: % do cartão de débito e de crédito em Configurações; a taxa vigente fica registrada no atendimento quando a forma de pagamento é escolhida (atendimentos antigos usam a taxa atual).
- **Repasses**: quanto pagar a cada parceira, registrar o pagamento com data e **comprovante (imagem)**, e enviar extrato.
- **Relatórios**: faturamento, repasses, custo de material, taxas de cartão, despesas, resultado do período (lucro líquido) e margem, custo e lucro por serviço, ticket médio, serviços mais feitos, desempenho por profissional, melhores clientes, formas de pagamento e exportação para planilha.
- **Clientes sem atendimento recente** (Relatórios): filtro por serviço e por dias sem atendimento, proximidade dos atendimentos do dia e envio de mensagens pelo WhatsApp com modelos editáveis (promoção, lembrei de você, estarei perto de você hoje…), com registro de quem já recebeu.
- **Backup** completo em um clique (Configurações).

## Quem vê o quê
| | Bruna (admin) | Parceira |
|---|---|---|
| Agenda | Todos os atendimentos | Só os dela |
| Nome da cliente, data, horário, local e serviços | Sim | Sim |
| Telefone, WhatsApp e e-mail da cliente | Sim | **Não** |
| Comprovante do repasse | Todos | Só os dela |
| Valor cobrado da cliente, desconto, taxa | Sim | **Nunca** |
| Valor a receber | Todos | Só o dela |
| Clientes, serviços, relatórios, configurações | Sim | Não |

Essa separação é garantida **no banco de dados** (regras RLS e funções que só devolvem
os campos permitidos), não apenas escondida na tela.

## Segurança do acesso
- Cada pessoa tem o próprio login. Senhas ficam no Supabase Auth (criptografadas), nunca no sistema.
- Senha forte obrigatória: mínimo 10 caracteres com maiúscula, minúscula, número e símbolo.
- Ninguém cria conta sozinho: a administradora gera um **código de convite** (uso único, vale 7 dias).
- Esqueceu a senha? A administradora usa **Resetar senha** e manda um novo convite.
- Parceira desativada perde o acesso na hora (pode ser reativada depois). Excluir a parceira apaga também o login dela.
- Um login que ficou sem cadastro (de uma parceira excluída antes) é removido sozinho ao gerar o convite para o mesmo e-mail.

## Hospedagem gratuita
- **Site**: GitHub Pages.
- **Banco de dados e logins**: Supabase (plano gratuito).
- O plano gratuito do Supabase pausa o banco após 7 dias sem uso; o robô em
  `.github/workflows/keepalive.yml` acessa o banco a cada 2 dias para evitar isso.
  Se mesmo assim pausar, entre em supabase.com → projeto → **Restore**.
- Faça um **backup mensal** em Configurações → Baixar backup.

## Arquivos
- `banco-de-dados.sql`: estrutura completa do banco (tabelas, regras de acesso, funções, bucket de comprovantes).
- `migracao-002.sql`: atualização aplicada em 04/12/2026 (contato da cliente oculto + comprovantes).
- `migracao-003.sql`: modelos de mensagem e histórico de envios pelo WhatsApp.
- `migracao-004.sql`: produtos e ficha de custo por serviço; custo de material registrado em cada atendimento (aplicada em 07/12/2026, somente acréscimos).
- `migracao-005.sql`: aniversário da cliente só com dia e mês (sem ano); copia dia/mês das datas já cadastradas, que continuam guardadas (aplicada em 07/12/2026, somente acréscimos).
- `migracao-006.sql`: despesas do mês e equipamentos, taxa da maquininha de cartão e proteções de acesso das parceiras (login removido junto com a parceira, aviso claro de acesso desativado) — somente acréscimos.
- `config.js`: endereço do banco (a chave "anon" é pública por natureza).
- Demais arquivos: o app (HTML/CSS/JS puro, sem build), bibliotecas incluídas localmente.
