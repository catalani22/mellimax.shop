INSERT INTO users (id, email, name, cpf, referral_code, created_at) VALUES
  (9001, 'ana.pedidos@example.com', 'Ana Souza', '52998224725', 'E2EANA001', datetime('now', '-2 day')),
  (9002, 'bruno.pedidos@example.com', 'Bruno Costa', '15350946056', 'E2EBRU002', datetime('now', '-2 day'));

INSERT INTO orders (id, user_id, cpf, status, payment_method, subtotal_brl, discount_pix_brl, total_brl, shipping_address_json, tracking_code, carrier, paid_at, shipped_at, created_at) VALUES
  (9101, 9001, '52998224725', 'paid', 'pix', 239.70, 12.00, 227.70, json_object('fullName', 'Ana Souza', 'cpf', '52998224725', 'birthDate', '1990-05-12', 'phone', '11988887777', 'cep', '01310000', 'street', 'Avenida Paulista', 'number', '1000', 'complement', 'apto 12, bloco B', 'neighborhood', 'Bela Vista', 'city', 'São Paulo', 'state', 'SP'), '', '', datetime('now'), NULL, datetime('now', '-3 hours')),
  (9102, 9002, '15350946056', 'paid', 'card', 96.80, 0, 96.80, json_object('fullName', 'Bruno Costa', 'cpf', '15350946056', 'birthDate', '1985-11-03', 'phone', '21988776655', 'cep', '22041001', 'street', 'Rua do Catete', 'number', '245', 'complement', 'Sem complemento', 'neighborhood', 'Catete', 'city', 'Rio de Janeiro', 'state', 'RJ'), '', '', datetime('now', '-1 hour'), NULL, datetime('now', '-2 hours')),
  (9103, 9001, '52998224725', 'pending', 'pix', 79.90, 4.00, 75.90, json_object('fullName', 'Ana Souza', 'cpf', '52998224725', 'birthDate', '1990-05-12', 'phone', '11988887777', 'cep', '01310000', 'street', 'Avenida Paulista', 'number', '1000', 'complement', 'Sem complemento', 'neighborhood', 'Bela Vista', 'city', 'São Paulo', 'state', 'SP'), '', '', NULL, NULL, datetime('now', '-50 minutes')),
  (9104, 9002, '15350946056', 'pending', 'crypto', 96.80, 4.84, 91.96, json_object('fullName', 'Bruno Costa', 'cpf', '15350946056', 'birthDate', '1985-11-03', 'phone', '21988776655', 'cep', '22041001', 'street', 'Rua do Catete', 'number', '245', 'complement', 'Sem complemento', 'neighborhood', 'Catete', 'city', 'Rio de Janeiro', 'state', 'RJ'), '', '', NULL, NULL, datetime('now', '-20 minutes')),
  (9105, 9001, '52998224725', 'shipped', 'pix', 79.90, 4.00, 75.90, json_object('fullName', 'Ana Souza', 'cpf', '52998224725', 'birthDate', '1990-05-12', 'phone', '11988887777', 'cep', '01310000', 'street', 'Avenida Paulista', 'number', '1000', 'complement', 'Sem complemento', 'neighborhood', 'Bela Vista', 'city', 'São Paulo', 'state', 'SP'), 'JTBR900000001', 'J&T Express', datetime('now', '-40 days'), datetime('now', '-39 days'), datetime('now', '-41 days')),
  (9106, 9002, '15350946056', 'delivered', 'card', 96.80, 0, 96.80, json_object('fullName', 'Bruno Costa', 'cpf', '15350946056', 'birthDate', '1985-11-03', 'phone', '21988776655', 'cep', '22041001', 'street', 'Rua do Catete', 'number', '245', 'complement', 'Sem complemento', 'neighborhood', 'Catete', 'city', 'Rio de Janeiro', 'state', 'RJ'), 'JTBR900000006', 'J&T Express', datetime('now', '-41 days'), datetime('now', '-39 days'), datetime('now', '-42 days')),
  (9107, 9001, '52998224725', 'cancelled', 'pix', 79.90, 4.00, 75.90, json_object('fullName', 'Ana Souza', 'cpf', '52998224725', 'birthDate', '1990-05-12', 'phone', '11988887777', 'cep', '01310000', 'street', 'Avenida Paulista', 'number', '1000', 'complement', 'Sem complemento', 'neighborhood', 'Bela Vista', 'city', 'São Paulo', 'state', 'SP'), '', '', NULL, NULL, datetime('now', '-5 days')),
  (9108, 9002, '15350946056', 'paid', 'card', 79.90, 0, 79.90, json_object('fullName', 'Bruno Costa', 'cpf', '15350946056', 'birthDate', '1985-11-03', 'phone', '21988776655', 'cep', '22041001', 'street', 'Rua do Catete', 'number', '245', 'complement', 'Sem complemento', 'neighborhood', 'Catete', 'city', 'Rio de Janeiro', 'state', 'RJ'), '', '', datetime('now', '-40 days'), NULL, datetime('now', '-41 days'));

INSERT INTO order_items (order_id, product_id, sku, title, qty, unit_price_brl, supplier_url) VALUES
  (9101, 2, 'AE-0002-1005010125051191', 'Cortador de Unha', 1, 79.90, 'https://www.aliexpress.com/item/9001001.html'),
  (9101, 3, 'AE-0003-1005012399920067', 'Lixadeira de Unha', 2, 79.90, 'https://www.aliexpress.com/item/9001002.html'),
  (9102, 5, 'AE-0005-1005011945969630', 'Power Bank', 1, 96.80, 'https://www.aliexpress.com/item/9001003.html'),
  (9103, 3, 'AE-0003-1005012399920067', 'Lixadeira de Unha', 1, 79.90, 'https://www.aliexpress.com/item/9001002.html'),
  (9104, 5, 'AE-0005-1005011945969630', 'Power Bank', 1, 96.80, 'https://www.aliexpress.com/item/9001003.html'),
  (9105, 2, 'AE-0002-1005010125051191', 'Cortador de Unha', 1, 79.90, 'https://www.aliexpress.com/item/9001001.html'),
  (9106, 5, 'AE-0005-1005011945969630', 'Power Bank', 1, 96.80, 'https://www.aliexpress.com/item/9001003.html'),
  (9107, 2, 'AE-0002-1005010125051191', 'Cortador de Unha', 1, 79.90, 'https://www.aliexpress.com/item/9001001.html'),
  (9108, 2, 'AE-0002-1005010125051191', 'Cortador de Unha', 1, 79.90, 'https://www.aliexpress.com/item/9001001.html');

INSERT INTO tickets (id, order_id, user_id, subject, message, status, admin_reply, created_at, updated_at) VALUES
  (9201, 9105, 9001, 'Onde está meu pedido?', 'Fiz o pedido 9105 e ainda não recebi o código de rastreio.', 'open', '', datetime('now', '-2 hours'), datetime('now', '-2 hours')),
  (9202, NULL, 9002, 'Troca de tamanho', 'Comprei o tamanho M, mas preciso do G.', 'open', '', datetime('now', '-1 hour'), datetime('now', '-1 hour')),
  (9203, 9101, 9001, 'Dúvida sobre a garantia', 'O produto veio com a embalagem amassada.', 'closed', 'Resolvido por e-mail.', datetime('now', '-1 day'), datetime('now', '-20 hours'));
