const lessons = [
  {
    topic: "SELECT",
    title: "顧客を全件表示する",
    prompt: "MST_CUSTOMER のすべての列と行を表示してください。",
    hint: "* はすべての列を表します。FROM の後ろにテーブル名を書きます。",
    starter: "SELECT\nFROM MST_CUSTOMER;",
    answer: "SELECT *\nFROM MST_CUSTOMER;"
  },
  {
    topic: "WHERE",
    title: "数量で注文を絞り込む",
    prompt: "数量が5以上の注文の order_id と quantity を、この順番で表示してください。",
    hint: "WHERE quantity >= 5 で絞り込めます。",
    starter: "SELECT order_id, quantity\nFROM TBL_ORDER\n",
    answer: "SELECT order_id, quantity\nFROM TBL_ORDER\nWHERE quantity >= 5;"
  },
  {
    topic: "ORDER BY",
    title: "単価順に商品を並べる",
    prompt: "商品名と単価を、単価の降順で表示してください。同額の場合は product_id の昇順に並べます。",
    hint: "ORDER BY に複数の列を指定すると、左から順に並べ替えの条件として使われます。",
    starter: "SELECT product_name, price\nFROM MST_PRODUCT\n",
    answer: "SELECT product_name, price\nFROM MST_PRODUCT\nORDER BY price DESC, product_id ASC;",
    ordered: true
  },
  {
    topic: "JOIN",
    title: "注文に顧客名と商品名を付ける",
    prompt: "すべての注文について、顧客名、商品名、数量をこの順番で表示してください。",
    hint: "ON 句で、注文と顧客を customer_id、注文と商品を product_id でそれぞれ結びます。",
    starter: "SELECT\nFROM TBL_ORDER o\nJOIN MST_CUSTOMER c ON \nJOIN MST_PRODUCT p ON ",
    answer: "SELECT c.customer_name, p.product_name, o.quantity\nFROM TBL_ORDER o\nJOIN MST_CUSTOMER c ON o.customer_id = c.customer_id\nJOIN MST_PRODUCT p ON o.product_id = p.product_id;"
  },
  {
    topic: "GROUP BY",
    title: "顧客別の注文金額を集計する",
    prompt: "注文した顧客ごとに、顧客IDと注文金額の合計（単価 × 数量、円）を、この順番で表示してください。",
    hint: "MST_PRODUCT と JOIN し、SUM(p.price * o.quantity) と GROUP BY o.customer_id を使います。",
    starter: "SELECT o.customer_id,\nFROM TBL_ORDER o\nJOIN MST_PRODUCT p ON o.product_id = p.product_id\n",
    answer: "SELECT o.customer_id, SUM(p.price * o.quantity) AS total_amount\nFROM TBL_ORDER o\nJOIN MST_PRODUCT p ON o.product_id = p.product_id\nGROUP BY o.customer_id;"
  },
  {
    topic: "LEFT JOIN",
    title: "注文ゼロの顧客も出す",
    prompt: "すべての顧客について、顧客名と注文件数をこの順番で表示してください。注文がない顧客は0件と表示します。",
    hint: "MST_CUSTOMER を左に置き、COUNT(o.order_id) を使います。対応する注文がない行では o.order_id は NULL です。",
    starter: "SELECT c.customer_name,\nFROM MST_CUSTOMER c\n",
    answer: "SELECT c.customer_name, COUNT(o.order_id) AS order_count\nFROM MST_CUSTOMER c\nLEFT JOIN TBL_ORDER o ON c.customer_id = o.customer_id\nGROUP BY c.customer_id, c.customer_name;"
  },
  {
    topic: "INSERT",
    title: "新しい注文を登録する",
    prompt: "注文ID 110、顧客ID 6、商品ID 2、数量 2 の注文を追加してください。",
    hint: "INSERT INTO の後にテーブル名と列名を書き、VALUES に同じ順番で値を指定します。顧客IDと商品IDはマスタに存在する必要があります。",
    starter: "INSERT INTO TBL_ORDER (order_id, customer_id, product_id, quantity)\nVALUES (",
    answer: "INSERT INTO TBL_ORDER (order_id, customer_id, product_id, quantity)\nVALUES (110, 6, 2, 2);",
    mutation: true
  },
  {
    topic: "UPDATE",
    title: "注文の数量を変更する",
    prompt: "注文ID 105 の数量を 8 に変更してください。",
    hint: "SET に新しい数量を書き、WHERE order_id = 105 で更新対象を絞ります。",
    starter: "UPDATE TBL_ORDER\nSET ",
    answer: "UPDATE TBL_ORDER\nSET quantity = 8\nWHERE order_id = 105;",
    mutation: true
  },
  {
    topic: "DELETE",
    title: "指定された注文を削除する",
    prompt: "注文ID 108 の行を削除してください。",
    hint: "DELETE FROM に続けて、WHERE order_id = 108 で対象を指定します。",
    starter: "DELETE FROM TBL_ORDER\n",
    answer: "DELETE FROM TBL_ORDER\nWHERE order_id = 108;",
    mutation: true
  },
  {
    topic: 'HAVING',
    title: '合計数量でグループを絞る',
    prompt: '注文数量の合計が10以上の顧客について、顧客IDと合計数量を表示してください。',
    hint: 'GROUP BY customer_id で集計し、HAVING SUM(quantity) >= 10 で集計後のグループを絞ります。',
    starter: 'SELECT customer_id, SUM(quantity) AS total_quantity\nFROM TBL_ORDER\n',
    answer: 'SELECT customer_id, SUM(quantity) AS total_quantity\nFROM TBL_ORDER\nGROUP BY customer_id\nHAVING SUM(quantity) >= 10;'
  },
  {
    topic: 'DISTINCT',
    title: '注文した顧客IDの重複を除く',
    prompt: '注文のある顧客のIDを、顧客ごとに1行ずつ表示してください。',
    hint: 'SELECT DISTINCT に続けて customer_id を指定します。',
    starter: 'SELECT\nFROM TBL_ORDER;',
    answer: 'SELECT DISTINCT customer_id\nFROM TBL_ORDER;'
  },
  {
    topic: 'BETWEEN',
    title: '価格帯で商品を検索する',
    prompt: '単価が4,000円以上30,000円以下の商品について、商品名と単価を表示してください。',
    hint: 'BETWEEN の上下限には、境界の値も含まれます。',
    starter: 'SELECT product_name, price\nFROM MST_PRODUCT\n',
    answer: 'SELECT product_name, price\nFROM MST_PRODUCT\nWHERE price BETWEEN 4000 AND 30000;'
  },
  {
    topic: 'EXISTS',
    title: '条件に合う注文がある顧客を探す',
    prompt: '数量が10以上の注文を1件以上持つ顧客の名前を表示してください。',
    hint: 'EXISTS の副問い合わせで、顧客IDが一致し、数量が10以上の注文を探します。',
    starter: 'SELECT c.customer_name\nFROM MST_CUSTOMER c\nWHERE EXISTS (\n  SELECT 1 FROM TBL_ORDER o\n);',
    answer: 'SELECT c.customer_name\nFROM MST_CUSTOMER c\nWHERE EXISTS (\n  SELECT 1 FROM TBL_ORDER o\n  WHERE o.customer_id = c.customer_id AND o.quantity >= 10\n);'
  },
  {
    topic: 'CASE',
    title: '単価で商品を分類する',
    prompt: '商品名と、単価が10,000円以上なら「高額」、それ以外なら「通常」と分類した結果を表示してください。',
    hint: 'CASE WHEN price >= 10000 THEN ... ELSE ... END を使います。',
    starter: 'SELECT product_name,\nFROM MST_PRODUCT;',
    answer: "SELECT product_name,\n       CASE WHEN price >= 10000 THEN '高額' ELSE '通常' END AS price_class\nFROM MST_PRODUCT;"
  },
  {
    topic: 'NVL',
    title: '注文がない顧客の数量を0にする',
    prompt: '全顧客の名前と、商品ID 1 の注文数量の合計を表示してください。該当する注文がない顧客は0にします。',
    hint: '商品IDの条件は LEFT JOIN の ON 句に置きます。SUM(o.quantity) が NULL の場合は NVL で0にできます。',
    starter: 'SELECT c.customer_name,\nFROM MST_CUSTOMER c\nLEFT JOIN TBL_ORDER o ON c.customer_id = o.customer_id\n',
    answer: 'SELECT c.customer_name, NVL(SUM(o.quantity), 0) AS total_quantity\nFROM MST_CUSTOMER c\nLEFT JOIN TBL_ORDER o ON c.customer_id = o.customer_id AND o.product_id = 1\nGROUP BY c.customer_id, c.customer_name;'
  },
  {
    topic: 'DECODE',
    title: '商品IDで表示ラベルを変える',
    prompt: '商品名と、商品IDが1なら「PC」、2なら「画面」、それ以外なら「周辺機器」としたラベルを表示してください。',
    hint: 'DECODE(product_id, 1, ..., 2, ..., ...) の順に指定します。',
    starter: 'SELECT product_name,\nFROM MST_PRODUCT;',
    answer: "SELECT product_name, DECODE(product_id, 1, 'PC', 2, '画面', '周辺機器') AS category\nFROM MST_PRODUCT;"
  },
  {
    topic: 'FETCH FIRST',
    title: '単価の高い商品を3件取得する',
    prompt: '商品名と単価を単価の降順で並べ、FETCH FIRST で先頭3件を表示してください。同額の場合は商品IDの昇順にします。',
    hint: 'ORDER BY の後ろに FETCH FIRST 3 ROWS ONLY を置きます。',
    starter: 'SELECT product_name, price\nFROM MST_PRODUCT\nORDER BY price DESC, product_id ASC\n',
    answer: 'SELECT product_name, price\nFROM MST_PRODUCT\nORDER BY price DESC, product_id ASC\nFETCH FIRST 3 ROWS ONLY;',
    ordered: true,
    exercise: 'fetch'
  },
  {
    topic: 'PL/SQL',
    title: '無名ブロックで注文を更新する',
    prompt: 'BEGIN ... END の中で、注文ID 101 の数量に1を加えてください。',
    hint: 'ブロック内に UPDATE 文を書きます。この演習は DML を実行する簡単な無名ブロックに対応します。',
    starter: 'BEGIN\n  \nEND;\n/',
    answer: 'BEGIN\n  UPDATE TBL_ORDER SET quantity = quantity + 1 WHERE order_id = 101;\nEND;\n/',
    mutation: true,
    exercise: 'block'
  },
  {
    topic: 'TRUNCATE TABLE',
    title: '注文テーブルを空にする',
    prompt: 'TRUNCATE TABLE を使って、TBL_ORDER の全行を取り除いてください。',
    hint: 'TRUNCATE TABLE の後に表名を書きます。ブラウザ版では、表定義を保持したまま全行を取り除いた結果を確認します。',
    starter: 'TRUNCATE TABLE ',
    answer: 'TRUNCATE TABLE TBL_ORDER;',
    mutation: true,
    exercise: 'truncate'
  },
  {
    topic: 'SELECT FOR UPDATE',
    title: '更新対象の注文を指定する',
    prompt: '注文ID 105 の全列を、SELECT ... FOR UPDATE で取得してください。',
    hint: 'WHERE の後ろに FOR UPDATE を付けます。この演習では対象行と構文を採点します。',
    starter: 'SELECT *\nFROM TBL_ORDER\nWHERE order_id = 105\n',
    answer: 'SELECT *\nFROM TBL_ORDER\nWHERE order_id = 105\nFOR UPDATE;',
    exercise: 'lock'
  },
  {
    topic: 'COMMIT',
    title: '注文の変更を確定する',
    prompt: '注文ID 105 の数量を11に更新し、COMMIT で確定してください。',
    hint: 'UPDATE 文に続けて COMMIT; を実行します。演習ではトランザクションが自動で始まります。',
    starter: 'UPDATE TBL_ORDER\nSET quantity = 11\nWHERE order_id = 105;\n',
    answer: 'UPDATE TBL_ORDER\nSET quantity = 11\nWHERE order_id = 105;\nCOMMIT;',
    mutation: true,
    exercise: 'commit'
  },
  {
    topic: 'ROLLBACK',
    title: '注文の削除を取り消す',
    prompt: '注文ID 101 を削除してから、ROLLBACK で元に戻してください。',
    hint: 'DELETE の直後と、ROLLBACK 後の両方の状態を確認します。',
    starter: 'DELETE FROM TBL_ORDER\nWHERE order_id = 101;\n',
    answer: 'DELETE FROM TBL_ORDER\nWHERE order_id = 101;\nROLLBACK;',
    mutation: true,
    exercise: 'rollback'
  },
  {
    topic: 'SAVEPOINT',
    title: 'セーブポイントまで取り消す',
    prompt: '注文ID 101 の数量を6に更新してから SAVEPOINT を作成してください。続けて注文ID 102 を削除し、セーブポイントまで戻してから確定してください。',
    hint: 'UPDATE → SAVEPOINT → DELETE → ROLLBACK TO → COMMIT の順です。セーブポイント名は自由です。',
    starter: 'UPDATE TBL_ORDER SET quantity = 6 WHERE order_id = 101;\nSAVEPOINT before_delete;\n',
    answer: 'UPDATE TBL_ORDER SET quantity = 6 WHERE order_id = 101;\nSAVEPOINT before_delete;\nDELETE FROM TBL_ORDER WHERE order_id = 102;\nROLLBACK TO before_delete;\nCOMMIT;',
    mutation: true,
    exercise: 'savepoint'
  },
  {
    topic: 'CREATE FUNCTION',
    title: '注文金額を返す関数を作る',
    prompt: '単価と数量をこの順で受け取り、単価 × 数量を返す数値関数 FN_ORDER_TOTAL を作ってください。',
    hint: 'BEGIN と END の間に RETURN 式を1つ書きます。採点時に複数の引数で戻り値を確認します。',
    starter: 'CREATE OR REPLACE FUNCTION fn_order_total(\n  p_price IN NUMBER, p_quantity IN NUMBER\n) RETURN NUMBER IS\nBEGIN\n  RETURN ;\nEND;\n/',
    answer: 'CREATE OR REPLACE FUNCTION fn_order_total(\n  p_price IN NUMBER, p_quantity IN NUMBER\n) RETURN NUMBER IS\nBEGIN\n  RETURN p_price * p_quantity;\nEND;\n/',
    exercise: 'function'
  },
  {
    topic: 'CREATE PROCEDURE',
    title: '注文数量を更新する手続きを作る',
    prompt: '注文IDと新しい数量をこの順で受け取り、その注文だけを更新する手続き PR_UPDATE_QUANTITY を作ってください。',
    hint: 'BEGIN と END の間に、引数を使った UPDATE 文を書きます。採点時に複数の注文を指定して実行します。',
    starter: 'CREATE OR REPLACE PROCEDURE pr_update_quantity(\n  p_order_id IN NUMBER, p_quantity IN NUMBER\n) AS\nBEGIN\n  \nEND;\n/',
    answer: 'CREATE OR REPLACE PROCEDURE pr_update_quantity(\n  p_order_id IN NUMBER, p_quantity IN NUMBER\n) AS\nBEGIN\n  UPDATE TBL_ORDER SET quantity = p_quantity WHERE order_id = p_order_id;\nEND;\n/',
    mutation: true,
    exercise: 'procedure'
  }
];
