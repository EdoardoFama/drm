-- 0005_hb20_1_0_comfort_plus_2015.sql: Refina veículo e catálogo HB20 especificamente para o Hyundai HB20 Comfort Plus 1.0 12V Flex 3 cilindros (2015)

-- 1. Atualiza os dados do veículo do usuário luispaulo
UPDATE carro
SET
  modelo = 'Hyundai HB20',
  ano = 2015,
  motor = '1.0 12V Kappa Flex (3 cilindros, 80 cv)',
  versao = 'Comfort Plus',
  observacoes = 'Hyundai HB20 1.0 Comfort Plus 2015 (3 cilindros, câmbio manual 5M, aro 14 — 175/70 R14) — Carro de Luis Paulo',
  tipo_veiculo = 'HB20'
WHERE LOWER(usuario) = 'luispaulo'
  AND LOWER(modelo) LIKE '%hb20%';

-- 2. Refina as peças do catálogo HB20 para códigos e especificações exatas do motor 1.0 12V Kappa 3 cilindros (2015)
UPDATE peca
SET
  observacoes = 'Capacidade com filtro no motor 1.0 12V Kappa (3 cil.): 2,9 litros. Troca a cada 10.000 km ou 12 meses (uso severo: 5.000 km ou 6 meses).'
WHERE nome = 'Óleo do motor 5W-30 100% Sintético (API SN/SP, ILSAC GF-5/GF-6)'
  AND tipo_veiculo = 'HB20';

UPDATE peca
SET
  codigo_oem = '26300-02503 / 26300-02502',
  observacoes = 'Motor 1.0 12V Kappa (3 cilindros). Equivalentes: Mann W7023 ou W6300, Mahle OC1225. Trocar sempre junto com o óleo do motor.'
WHERE nome = 'Filtro de óleo do motor'
  AND tipo_veiculo = 'HB20';

UPDATE peca
SET
  codigo_oem = '28113-04000 / 28113-1Y100',
  observacoes = 'Motor 1.0 12V Kappa (3 cilindros). Equivalentes: Mann C22015, Tecfil ARL2338, Mahle LX3800, Fram CA11432, Wega JFAK16.'
WHERE nome = 'Filtro de ar do motor'
  AND tipo_veiculo = 'HB20';

UPDATE peca
SET
  nome = 'Óleo do câmbio manual (75W-85 API GL-4)',
  codigo_oem = '75W-85 API GL-4',
  observacoes = 'Câmbio manual de 5 marchas do HB20 1.0 Comfort Plus 2015. Capacidade aproximada: 1,9 L.'
WHERE nome IN (
    'Óleo do câmbio (Manual 75W-85 GL-4 / Automático ATF SP-III ou SP-IV)',
    'Óleo do câmbio manual (75W-85 API GL-4)'
  )
  AND tipo_veiculo = 'HB20';

UPDATE peca
SET
  nome = 'Correia Poly-V do alternador, bomba d''água e ar-condicionado',
  codigo_oem = '25212-04000 (5PK1255 / 5PK1257)',
  fabricante = 'Hyundai Mobis / ContiTech / Gates / Dayco',
  observacoes = 'Motor 1.0 12V Kappa (3 cil.) usa corrente de comando (sem correia dentada). Esta correia 5PK aciona alternador, bomba d''água e compressor do A/C.'
WHERE nome IN (
    'Correia Poly-V (alternador, ar-condicionado e direção hidráulica)',
    'Correia Poly-V do alternador, bomba d''água e ar-condicionado'
  )
  AND tipo_veiculo = 'HB20';

INSERT INTO peca (nome, categoria_id, codigo_oem, fabricante, intervalo_km, intervalo_meses, observacoes, tipo_veiculo)
SELECT 'Correia da direção hidráulica (3PK670)',
       (SELECT id FROM categoria_peca WHERE nome='Motor'),
       '3PK670',
       'Gates / Dayco / ContiTech',
       60000,
       48,
       'Correia auxiliar exclusiva da bomba de direção hidráulica no HB20 1.0 12V 3 cilindros (2012–2015).',
       'HB20'
WHERE NOT EXISTS (
  SELECT 1 FROM peca WHERE nome = 'Correia da direção hidráulica (3PK670)' AND tipo_veiculo = 'HB20'
);

UPDATE peca
SET
  codigo_oem = '24321-04000',
  observacoes = 'Motor 1.0 12V Kappa (3 cilindros) usa corrente metálica de sincronismo (sem correia dentada). Inspecionar se houver ruído metálico na partida a frio.'
WHERE nome = 'Kit corrente de comando (corrente, tensor hidráulico e guias)'
  AND tipo_veiculo = 'HB20';

UPDATE peca
SET
  codigo_oem = '22441-04000',
  observacoes = 'Motor 1.0 12V Kappa (3 cilindros). Substituir em caso de ressecamento ou vazamento de óleo na parte superior do motor ou poços de vela.'
WHERE nome = 'Junta da tampa de válvulas'
  AND tipo_veiculo = 'HB20';

UPDATE peca
SET
  nome = 'Velas de ignição (jogo com 3 velas — NGK LKR7D-DE)',
  codigo_oem = 'NGK LKR7D-DE / OEM 18827-09080',
  fabricante = 'NGK / Hyundai Mobis',
  observacoes = 'Jogo com 3 velas para o motor 1.0 12V Kappa Flex 3 cilindros (2012–2015). Substituir a cada 40.000 km ou 36 meses.'
WHERE nome IN (
    'Velas de ignição (jogo com 3 velas 1.0 / 4 velas 1.6)',
    'Velas de ignição (jogo com 3 velas — NGK LKR7D-DE)'
  )
  AND tipo_veiculo = 'HB20';

UPDATE peca
SET
  codigo_oem = '27301-04000',
  observacoes = 'Motor 1.0 12V Kappa utiliza 3 bobinas individuais tipo caneta (COP — 1 por cilindro), sem cabos de vela nem distribuidor.'
WHERE nome = 'Bobina de ignição individual (COP — tipo caneta)'
  AND tipo_veiculo = 'HB20';

UPDATE peca
SET
  codigo_oem = '39210-04000',
  observacoes = 'Motor 1.0 12V Kappa Flex. Substituir em caso de luz de injeção acesa (diagnóstico OBD2), falhas na mistura ou consumo elevado.'
WHERE nome = 'Sonda lambda (sensor de oxigênio pré / pós-catalisador)'
  AND tipo_veiculo = 'HB20';

UPDATE peca
SET
  codigo_oem = '25500-2B000 / 25631-2B051',
  fabricante = 'Hyundai Mobis / MTE-Thomson (VT441.88)',
  observacoes = 'Motor 1.0 12V Kappa (bloco e cabeçote em alumínio). Troca preventiva recomendada perto de 80.000–100.000 km para evitar superaquecimento.'
WHERE nome = 'Válvula termostática (e flange/carcaça)'
  AND tipo_veiculo = 'HB20';

UPDATE peca
SET
  codigo_oem = '25100-04000',
  observacoes = 'Motor 1.0 12V Kappa 3 cilindros (G3LA). Inspecionar folga no eixo e sinais de vazamento a cada revisão; troca preventiva aos 100.000 km.'
WHERE nome = 'Bomba d''água'
  AND tipo_veiculo = 'HB20';

UPDATE peca
SET
  codigo_oem = '58101-1SA00 (Cobreq N-1286)',
  observacoes = 'Pastilhas dianteiras para HB20 1.0 12V (2012–2019). Equivalente Cobreq N-1286 / Fras-le PD/1438. Inspecionar espessura a cada 10.000 km.'
WHERE nome = 'Pastilhas de freio dianteiras (jogo)'
  AND tipo_veiculo = 'HB20';

UPDATE peca
SET
  codigo_oem = '41100-02510',
  observacoes = 'Kit embreagem do HB20 1.0 12V Kappa (3 cilindros, câmbio manual 5 marchas). Verificar cilindro mestre/auxiliar hidráulico se o pedal pesar.'
WHERE nome = 'Kit embreagem (disco, platô e rolamento)'
  AND tipo_veiculo = 'HB20';

UPDATE peca
SET
  nome = 'Bateria 12V 50Ah (caixa alta — polo positivo direito)',
  codigo_oem = 'Moura M50JD (45Ah / 50Ah Caixa Alta)',
  observacoes = 'HB20 Hatch 1.0 Comfort Plus 2015 utiliza bateria 45Ah/50Ah caixa alta com polo positivo direito (ex.: Moura M50JD). Testar carga anualmente após 2 anos.'
WHERE nome = 'Bateria 12V 50Ah (caixa alta — polo positivo direito)'
  AND tipo_veiculo = 'HB20';

UPDATE peca
SET
  nome = 'Pneus 175/70 R14 (medida original Comfort Plus 1.0)',
  codigo_oem = '175/70 R14 84T',
  observacoes = 'Medida original de fábrica do HB20 1.0 Comfort Plus 2015 (rodas aro 14). Calibragem típica: 32 PSI (conferir etiqueta na coluna da porta). Trocar ao atingir TWI (1,6 mm).'
WHERE nome IN (
    'Pneus (175/70 R14 no 1.0 ou 185/60 R15 no 1.6/Style/Premium)',
    'Pneus 175/70 R14 (medida original Comfort Plus 1.0)'
  )
  AND tipo_veiculo = 'HB20';
