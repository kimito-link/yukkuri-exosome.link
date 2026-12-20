/**
 * 施術イメージ（試作）— 自分の写真で「施術したら…」のイメージを見る
 *
 * ★写真は端末の中だけで扱う。サーバーへ送らない・localStorage/IndexedDB にも保存しない。
 *   読み込んだ画像はメモリ上の canvas にだけ置き、「写真を消す」かページを閉じれば消える。
 *   外部サービスへの通信はしない。顔の自動合わせは src/vendor に同梱した MediaPipe を端末内で動かすだけで、
 *   読み込めないときは利用者が枠を合わせる。
 * ★医療広告ガイドラインに配慮し、出す絵は「加工によるイメージ」で効果の予測ではない。
 *   加工後の絵には必ず「加工イメージ」の文字を焼き込み、変化の大きさにも上限を設ける。
 * ★料金は提携クリニックの料金表（2026-12-07 確認・税込）。画面にクリニック名は出さない。
 */
(function () {
    'use strict';

    // kind: 'lift' | 'jaw' | 'wrinkle' | 'skin' | 'card'（card は写真を加工せず説明だけ）
    // group: 'partner'（提携クリニックの料金表にあるメニュー）| 'other'（一般的な美容施術・料金は出さない）
    var BOTOX_RISKS = ['注射したところの内出血・腫れ・痛み', '時間とともに元に戻っていく（一般に数か月）', 'ボツラックスは国内未承認の医薬品'];
    var MENUS = [
        {
            id: 'mesogun', group: 'partner',
            name: 'メソガン U225',
            kind: 'skin',
            price: 55000,
            what: '細い針で美容成分を肌に均一に入れていく施術。毛穴・小じわ・ハリが気になる人が相談するメニュー（頭皮にも使えるそう）。',
            image: 'お肌の質感をなめらか・明るめにした加工をしています。',
            risks: ['直後の赤み・腫れ（数時間で落ち着くことが多い）', '内出血やひっかき傷のような跡（1〜10日ほど）', '針のあと（3日〜1週間ほど）', '日焼けすると色素沈着のおそれ', '使う薬剤は未承認薬'],
            tanu: '細い針で肌に美容成分を入れていく施術ね。ここではお肌をなめらか・明るめに加工してみたわ。針のあとが数日残ることもあるから、予定とも相談してね。'
        },
        {
            id: 'botox-face', group: 'partner',
            name: 'ボトックス（ボツラックス）表情筋',
            kind: 'wrinkle',
            price: 14300,
            what: '表情を作る筋肉の動きをおだやかにする注射。おでこ・眉間・目じりの表情じわが気になる人が相談するメニュー。',
            image: 'おでこ・眉間・目じりのシワを目立ちにくくした加工をしています。',
            risks: ['表情の動かしにくさ・左右差'].concat(BOTOX_RISKS),
            tanu: 'おでこや目じりのシワが目立ちにくくなったら…っていう加工ね。表情の動き方も変わるから、どこに打つかは先生とよく相談するのがいちばんよ。'
        },
        {
            id: 'botox-jaw', group: 'partner',
            name: 'ボトックス（ボツラックス）エラ',
            kind: 'jaw',
            price: 22000,
            what: '食いしばりで使うエラの筋肉（咬筋）に打つ注射。エラの張りが気になる人が相談するメニュー。',
            image: 'エラまわりを少し細くした加工をしています。',
            risks: ['噛むときの違和感'].concat(BOTOX_RISKS),
            tanu: 'エラの筋肉に打つメニューね。ここではフェイスラインを細めに加工してるだけ。骨の形は変わらないから、自分に合うかは診てもらってからね。'
        },
        {
            id: 'botox-armpit', group: 'partner',
            name: 'ボトックス（ボツラックス）脇',
            kind: 'card',
            price: 35000,
            what: '脇の汗が気になる人が相談するメニュー。顔には出ないので、写真の加工はせず説明だけにしています。',
            risks: ['ほかの場所の汗が増えたと感じることがある'].concat(BOTOX_RISKS),
            tanu: '脇は顔に出ないから、写真じゃなくてカードで説明するわね。汗のことって人に聞きにくいけど、先生には気軽に聞いていいのよ。'
        },
        {
            id: 'botox-shoulder', group: 'partner',
            name: 'ボトックス（ボツラックス）肩',
            kind: 'card',
            price: 45000,
            what: '首から肩にかけての筋肉（僧帽筋）に打つ注射。肩まわりのラインやこりが気になる人が相談するメニュー。写真の加工はせず説明だけにしています。',
            risks: ['腕や肩のだるさ'].concat(BOTOX_RISKS),
            tanu: '肩は首から肩のラインの筋肉に打つメニューね。こっちも写真じゃなくて説明だけにしてるわ。肩こりがつらいなら、まずそこから話してみて。'
        },
        {
            id: 'finasteride', group: 'partner',
            name: 'AGA 内服（フィナステリド）',
            kind: 'hair',
            price: 7700,
            what: 'AGA（男性型脱毛症）の進行をおさえるために使われる飲み薬。薄毛が気になる人が相談するメニュー。',
            image: '生えぎわ・頭頂部の髪を濃く見せた加工をしています。',
            risks: ['性欲の低下・勃起しにくくなることがある', '肝機能の数値が変わることがある', '続けて様子を見る薬（一般に半年ほど）', '女性、とくに妊娠中・妊娠の可能性がある人は飲めない・触れない'],
            tanu: '髪のことって気になるわよね。ここでは生えぎわを少し濃く見せた加工よ。フィナステリドは飲み薬だから、合うかどうかや副作用のことは先生にしっかり聞いてね。女性は飲めない薬だから、そこも相談してみて。'
        },
        {
            id: 'mesogun-scalp', group: 'partner',
            name: 'メソガン U225（頭皮）',
            kind: 'hair',
            price: 55000,
            what: 'メソガンは頭皮にも使えるそう。細い針で頭皮に成分を入れていく施術で、髪のボリュームが気になる人が相談するメニュー。',
            image: '生えぎわ・頭頂部の髪を濃く見せた加工をしています。',
            risks: ['直後の赤み・腫れ', '内出血やひっかき傷のような跡（1〜10日ほど）', '使う薬剤は未承認薬'],
            tanu: '頭皮に打つ使い方もあるみたい。ここで見えてるのは髪を濃くした加工だから、どのくらい通うのか、飲み薬と組み合わせるのかは先生と決めてね。'
        },
        {
            id: 'futae', group: 'other',
            name: '二重（埋没法）',
            kind: 'eyes',
            what: 'まぶたを細い糸でとめて二重のラインを作る施術。切らない方法として相談されることが多いメニュー。',
            image: '目もとを少し大きく見せ、二重のラインを描き足した加工をしています。',
            risks: ['腫れ・内出血（数日〜2週間ほど）', 'ラインの左右差', '糸がゆるんでラインが戻ることがある', 'まれに感染・糸の露出'],
            tanu: '二重ってテンション上がるわよね。ここではラインを描き足して目もとを少し大きく見せた加工よ。幅やラインの形は先生と決めるところだから、なりたいイメージを持っていくといいわ。'
        },
        {
            id: 'hifu', group: 'other',
            name: 'ハイフ（HIFU）',
            kind: 'lift',
            what: '超音波の熱を皮膚の奥に当てる施術。フェイスラインのもたつきが気になる人が相談することが多いメニュー。',
            image: 'フェイスラインを少し上へ引き上げた加工をしています。',
            risks: ['当てている間の痛み・熱さ', '赤み・腫れ・むくみ（数日で落ち着くことが多い）', 'まれにやけど・しびれ'],
            tanu: 'ハイフは超音波を当てる施術ね。今見えてるのは、フェイスラインをちょっと持ち上げてみた「加工」よ。ほんとの変わり方は人それぞれだから、気になったら先生に聞いちゃお。'
        },
        {
            id: 'thread', group: 'other',
            name: '糸リフト',
            kind: 'lift',
            what: 'とけていく糸を皮膚の下に入れて引き上げる施術。たるみが気になる人が相談するメニュー。',
            image: 'ほお〜フェイスラインを引き上げた加工をしています。',
            risks: ['腫れ・内出血・つっぱり感', '口を大きく開けたときの痛み', '糸が触れる・ひきつれ', 'まれに感染'],
            tanu: '糸で引き上げるメニューね。加工だとハイフと似た見え方になるけど、やり方もダウンタイムも全然ちがうのよ。どっちが合うかは先生に聞くのが早いわ。'
        },
        {
            id: 'hyaluronic', group: 'other',
            name: 'ヒアルロン酸（ほうれい線）',
            kind: 'nasolabial',
            what: 'ヒアルロン酸を注入して溝をふっくらさせる施術。ほうれい線が気になる人が相談するメニュー。',
            image: 'ほうれい線のあたりの影をうすくした加工をしています。',
            risks: ['内出血・腫れ・凸凹', '時間とともに吸収されていく', 'まれに血管がつまる重い合併症'],
            tanu: 'ほうれい線の影をうすくしてみた加工ね。ヒアルロン酸は入れる量や場所で印象がけっこう変わるから、先生と鏡を見ながら決めるのがおすすめよ。'
        },
        {
            id: 'lips', group: 'other',
            name: '唇ヒアルロン酸',
            kind: 'lips',
            what: '唇にヒアルロン酸を入れて形やボリュームを整える施術。',
            image: '唇を少しふっくら見せた加工をしています。',
            risks: ['腫れ・内出血（数日ほど）', '左右差・しこり', '時間とともに吸収されていく', 'まれに血管がつまる重い合併症'],
            tanu: '唇をちょっとふっくらさせた加工よ。ぷるっとさせたいのか、形を整えたいのか、なりたい感じを先生に伝えるとスムーズね。'
        },
        {
            id: 'spot', group: 'other',
            name: 'しみ取り（レーザー・光治療）',
            kind: 'spot',
            what: 'レーザーや光を当ててしみ・くすみに働きかける施術。しみの種類で向く方法が変わるメニュー。',
            image: '肌の色むらをならした加工をしています。',
            risks: ['赤み・かさぶた', '一時的にしみが濃く見えることがある（炎症後の色素沈着）', '紫外線対策が必要'],
            tanu: 'お肌の色むらをならした加工ね。しみって種類がいろいろあって、合う方法もちがうの。まず先生に見てもらうところからよ。'
        },
        {
            id: 'fat', group: 'other',
            name: '脂肪溶解注射（あご下）',
            kind: 'chin',
            what: '薬剤を注射して、あご下やフェイスラインの脂肪に働きかける施術。',
            image: 'あご下〜フェイスラインをすっきり見せた加工をしています。',
            risks: ['腫れ・内出血・痛み', '何回か続けることが多い', '国内未承認の薬剤が使われることがある'],
            tanu: 'あご下をすっきり見せた加工ね。こういうのは1回じゃなくて回数を重ねることが多いから、通うペースも先生と相談してね。'
        },
        {
            id: 'hair-transplant', group: 'other',
            name: '自毛植毛',
            kind: 'hair',
            what: '後頭部などの自分の髪を、薄くなったところへ移す手術。',
            image: '生えぎわ・頭頂部の髪を濃く見せた加工をしています。',
            risks: ['腫れ・痛み・かさぶた', '移した髪が一時的に抜けることがある', '採ったところの傷あと', '手術のため費用・ダウンタイムが大きめ'],
            tanu: '自分の髪を移す手術ね。加工だとほかの方法と同じ見え方になるけど、やり方も費用もぜんぜんちがうの。いくつかの方法を並べて先生に聞くのがいちばんよ。'
        },
        {
            id: 'dermapen', group: 'other',
            name: 'ダーマペン',
            kind: 'skin',
            what: '極細の針で肌に小さな穴をあける施術。毛穴やニキビあとが気になる人が相談するメニュー。',
            image: 'お肌の質感をなめらかにした加工をしています。',
            risks: ['赤み・ヒリヒリ感（数日ほど）', '一時的な肌荒れ・乾燥', 'まれに感染・色素沈着'],
            tanu: 'お肌の質感をなめらかにした加工よ。施術のあと数日は赤くなりやすいから、大事な予定の前は避けるのがコツね。'
        }
    ];

    // ---------- 施術といっしょに、毎日のケア（ロンジェビティ） ----------
    // 書き方は .claude/skills/longevity（言えることは強く、言えないことは言わない）。
    // 段: A=くらべた試験がある / B=関連の報告（因果ではない）/ C=研究中（動物・小規模が中心）。効能語（若返る・効く 等）は使わない。
    // 出典: uv=Hughes ほか Ann Intern Med 2013（日焼け止めの毎日使用のランダム化比較、4.5年）
    //       smoke=喫煙と顔のしわの関連（Kadunce ほか Ann Intern Med 1991 など観察研究）
    //       heal=Møller ほか Lancet 2002（手術前の禁煙で傷の合併症が減ったランダム化比較）
    //       hair=Su・Chen Arch Dermatol 2007（喫煙と男性型脱毛の関連、横断研究）
    var CARE = {
        uv: { grade: 'A', title: '日焼け止めを毎日ぬる',
            text: '日焼け止めを毎日ぬった人たちは、ぬりたいときだけの人たちより、4年半後の肌の光による老化の進み方がゆるやかだった、という比較試験があります。' },
        smoke: { grade: 'B', title: 'たばこを控える',
            text: 'たばこを吸う人ほど顔のしわが多い傾向が、観察研究で報告されています（関連であって、たばこだけが原因と言い切れるわけではありません）。' },
        heal: { grade: 'A', title: '施術の前後はたばこを控える',
            text: 'たばこは傷の治りを遅らせることが知られていて、手術の前に禁煙すると傷のトラブルが減った、という比較試験があります。' },
        hair: { grade: 'B', title: '髪のことは、生活習慣だけで決めつけない',
            text: 'たばこを吸う男性で薄毛が進みやすい関連が報告されています。ただしAGAは生活習慣を整えるだけで止めるのは難しいと考えられているので、気になったら早めに先生へ。' }
    };
    var CARE_GRADE = { A: 'くらべた試験あり', B: '関連の報告', C: '研究中' };
    var MENU_CARE = {
        'mesogun': ['uv', 'smoke'], 'dermapen': ['uv', 'smoke'], 'spot': ['uv'],
        'hifu': ['uv', 'smoke'], 'botox-face': ['uv', 'smoke'],
        'hyaluronic': ['heal', 'uv'], 'thread': ['heal', 'uv'], 'futae': ['heal'],
        'lips': ['heal'], 'fat': ['heal'],
        'finasteride': ['hair'], 'mesogun-scalp': ['hair'], 'hair-transplant': ['heal', 'hair']
    };

    // 体の土台（どの施術でも出す）。kimito.link のランキングと同じ「睡眠・歩数・ファスティング」。
    // 出典: sleep=Spiegel ほか Ann Intern Med 2004（寝不足でレプチン低下・グレリン上昇、介入研究）
    //             Axelsson ほか BMJ 2010（寝不足の顔写真は疲れて見えると評価された、小規模の実験）
    //       walk=Paluch ほか Lancet Public Health 2022（歩数と死亡の関連、15コホートのメタ解析）
    //       つながり（HTML側）=Holt-Lunstad ほか PLoS Med 2010（社会的つながりと死亡、148研究のメタ解析）
    //       fast=オートファジーと空腹時間の研究は多くが酵母・動物（スキル第2〜3節）。長さは競わせない。
    var BASE_CARE = [
        { key: 'sleep', grade: 'A', title: '眠る',
            text: '寝不足が続くと、満腹のサイン（レプチン）が下がって空腹のサイン（グレリン）が上がり、翌日に食べ過ぎやすくなることが分かっています。寝不足の日の顔は、ほかの人から「疲れて見える」と評価されやすかったという小さな実験もあります。',
            link: '../', linkText: 'このアプリで睡眠を記録する' },
        { key: 'walk', grade: 'B', title: '歩く',
            text: '1日の歩数が多い人ほど、亡くなるリスクが低い傾向が、たくさんの観察研究をまとめた分析で報告されています（60歳以上は6,000〜8,000歩、60歳未満は8,000〜10,000歩あたりで頭打ち）。関連であって、歩けば必ず、という話ではありません。',
            link: 'https://kimito.link/dashboard/longevity/', linkText: 'kimito.link で歩数を記録する' },
        { key: 'fast', grade: 'C', title: 'ファスティング（空腹の時間）',
            text: '空腹の時間とオートファジー（細胞の中の古い部品を分解して再利用するしくみ）の話は、多くが酵母や動物の研究です。ヒトで何時間から起きるかは分かっていません。施術の前後や、持病・服薬があるときは先生に相談してからにしてね。',
            link: 'https://kimito.link/dashboard/longevity/', linkText: 'kimito.link で記録した日を数える' }
    ];

    /** この端末に記録された直近7日の睡眠のうち、7時間以上の日数（記録がなければ null） */
    function recentSleepDays() {
        if (typeof YEStorage === 'undefined') return null;
        var n = 0, any = false;
        for (var i = 0; i < 7; i++) {
            var d = new Date(); d.setDate(d.getDate() - i);
            var key = 'sleep_' + d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
            var rec = YEStorage.get(key, null);
            if (rec && rec.minutes) { any = true; if (rec.minutes >= 420) n++; }
        }
        return any ? n : null;
    }

    function careItem(c) {
        var li = document.createElement('li');
        li.className = 'bs-care__item';
        var head = document.createElement('p');
        head.className = 'bs-care__title';
        var tag = document.createElement('span');
        tag.className = 'bs-care__grade bs-care__grade--' + c.grade;
        tag.textContent = CARE_GRADE[c.grade];
        head.appendChild(document.createTextNode(c.title));
        head.appendChild(tag);
        var body = document.createElement('p');
        body.className = 'bs-care__text';
        body.textContent = c.text;
        li.appendChild(head); li.appendChild(body);
        if (c.key === 'sleep') {
            var days = recentSleepDays();
            if (days !== null) {
                var mine = document.createElement('p');
                mine.className = 'bs-care__mine';
                mine.textContent = 'あなたの記録：この1週間で7時間以上眠れた日は ' + days + '日';
                li.appendChild(mine);
            }
        }
        if (c.link) {
            var a = document.createElement('a');
            a.className = 'bs-care__link';
            a.href = c.link;
            a.textContent = c.linkText;
            if (/^https:/.test(c.link)) {
                a.target = '_blank'; a.rel = 'noopener';
                a.setAttribute('data-ref-link', '');
                if (typeof RefPartner !== 'undefined' && RefPartner.getKimitoUrlWithRef) a.href = RefPartner.getKimitoUrlWithRef(c.link);
            }
            li.appendChild(a);
        }
        return li;
    }

    function renderCare() {
        var box = $('bs-care');
        if (!box) return;
        box.hidden = !state.menu;
        if (!state.menu) return;
        var extra = $('bs-care-extra');
        extra.innerHTML = '';
        (MENU_CARE[state.menu.id] || []).forEach(function (k) { extra.appendChild(careItem(CARE[k])); });
        $('bs-care-extra-box').hidden = !extra.children.length;
        var base = $('bs-care-list');
        if (!base.children.length) BASE_CARE.forEach(function (c) { base.appendChild(careItem(c)); });
    }


    var TANU_PICK = 'まずは自分の写真を選ぶか、見本の顔で試してみて。写真はこの端末の中だけで加工するわ。';
    var TANU_START = '気になるところをクリックかタップしてみて。押しっぱなしにすると範囲が広がるし、なぞって選んでもいいわよ。そこで何をしたいか選ぶと、加工のイメージが見られるの。';

    var MAX_SIDE = 720;          // 加工する画像の長い辺（端末の負担を抑える）
    var STRENGTH_CAP = 0.7;      // 「強め」でもやりすぎない上限（誤解を生む大きな変化を描かない）

    // 顔の部位。shape は枠の中の楕円 [u, v, 横の半径, 縦の半径]（u は左右、v は上下。-1〜1 が枠）
    // mirror: 左右の両側にある部位。actions: その部位で「何をしたいか」と、合うメニュー（先頭が料金のわかるメニュー）
    var REGIONS = [
        { id: 'hair', name: '髪・生えぎわ', shape: [0, -0.92, 0.6, 0.12],
          actions: [['髪を濃く見せる', ['finasteride', 'mesogun-scalp', 'hair-transplant']]] },
        { id: 'forehead', name: 'おでこ', shape: [0, -0.64, 0.55, 0.15],
          actions: [['シワを目立たなく', ['botox-face']], ['肌をなめらかに', ['mesogun', 'dermapen']]] },
        { id: 'glabella', name: '眉間', shape: [0, -0.36, 0.1, 0.07],
          actions: [['シワを目立たなく', ['botox-face']]] },
        { id: 'eyes', name: '目もと・まぶた', shape: [0.33, -0.21, 0.2, 0.09], mirror: true,
          actions: [['二重にする', ['futae']], ['目もとのシワを目立たなく', ['botox-face']]] },
        { id: 'crow', name: '目じり', shape: [0.74, -0.19, 0.1, 0.1], mirror: true,
          actions: [['シワを目立たなく', ['botox-face']]] },
        { id: 'nose', name: '鼻', shape: [0, 0.16, 0.15, 0.2],
          actions: [['毛穴を目立たなく', ['dermapen', 'mesogun']], ['しみ・色むらをならす', ['spot']]] },
        { id: 'cheek', name: 'ほお', shape: [0.47, 0.15, 0.2, 0.16], mirror: true,
          actions: [['肌をなめらかに', ['mesogun', 'dermapen']], ['しみ・色むらをならす', ['spot']], ['引き上げる', ['hifu', 'thread']]] },
        { id: 'nasolabial', name: 'ほうれい線', shape: [0.28, 0.38, 0.1, 0.14], mirror: true,
          actions: [['影をうすく', ['hyaluronic']], ['引き上げる', ['hifu', 'thread']]] },
        { id: 'mouth', name: '口もと・唇', shape: [0, 0.56, 0.27, 0.09],
          actions: [['唇をふっくら', ['lips']]] },
        { id: 'jaw', name: 'エラ', shape: [0.86, 0.58, 0.15, 0.2], mirror: true,
          actions: [['細く見せる', ['botox-jaw']]] },
        { id: 'faceline', name: 'フェイスライン', shape: [0.6, 0.82, 0.18, 0.12], mirror: true,
          actions: [['引き上げる', ['hifu', 'thread']], ['細く見せる', ['botox-jaw']]] },
        { id: 'chin', name: 'あご下', shape: [0, 1.0, 0.35, 0.12],
          actions: [['すっきり見せる', ['fat']]] }
    ];
    var WHOLE_FACE = { id: 'whole', name: '顔全体',
        actions: [['肌をなめらかに', ['mesogun', 'dermapen']], ['しみ・色むらをならす', ['spot']], ['引き上げる', ['hifu', 'thread']]] };

    // 写真の上に並べる部位のボタン（押すとその場所を囲んで「なにをする？」を出す）
    var PART_BUTTONS = [
        ['hair', '髪の毛'], ['forehead', '額'], ['glabella', '眉間'], ['eyes', '目もと'], ['nose', '鼻'],
        ['cheek', 'ほお'], ['nasolabial', 'ほうれい線'], ['mouth', '口もと'], ['jaw', 'エラ'],
        ['faceline', 'フェイスライン'], ['chin', 'あご下'], ['whole', '顔全体']
    ];

    function regionById(id) {
        if (id === 'whole') return WHOLE_FACE;
        for (var i = 0; i < REGIONS.length; i++) if (REGIONS[i].id === id) return REGIONS[i];
        return null;
    }

    function menuById(id) {
        for (var i = 0; i < MENUS.length; i++) if (MENUS[i].id === id) return MENUS[i];
        return null;
    }

    var state = {
        src: null,         // 元画像（ImageData を作る canvas）
        w: 0, h: 0,
        oval: null,        // { cx, cy, rx, ry }（画像の座標）
        menu: null,
        strength: 0.6,
        step: 'pick',      // pick → align → view
        mode: 'mark',      // view の中: mark（部位をえらぶ）/ compare（左右で比べる）
        region: null,      // えらんだ部位
        strokes: [],       // なぞった線（画像の座標の点の配列の配列）。タップのときは空で region の形を使う
        mirror: true,      // 左右両方に
        mask: null         // えらんだ範囲（0〜1、画素ごと）
    };

    var $ = function (id) { return document.getElementById(id); };

    // ---------- 画像の読み込み（端末内だけ） ----------

    function loadFromBlobUrl(url, ovalHint) {
        var img = new Image();
        img.onload = function () {
            var scale = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
            var w = Math.round(img.naturalWidth * scale);
            var h = Math.round(img.naturalHeight * scale);
            var c = document.createElement('canvas');
            c.width = w; c.height = h;
            c.getContext('2d').drawImage(img, 0, 0, w, h);
            if (url.indexOf('blob:') === 0) URL.revokeObjectURL(url);
            state.src = c; state.w = w; state.h = h;
            state.oval = ovalHint
                ? { cx: ovalHint.cx * w, cy: ovalHint.cy * h, rx: ovalHint.rx * w, ry: ovalHint.ry * h }
                : { cx: w / 2, cy: h * 0.46, rx: w * 0.26, ry: h * 0.27 };
            if (ovalHint) {
                // 見本の顔は位置がわかっているので、そのまま部位をえらぶ画面へ
                enterView();
            } else {
                setStep('align');
                autoAlign(c);
            }
        };
        img.onerror = function () {
            if (url.indexOf('blob:') === 0) URL.revokeObjectURL(url);
            showMessage('写真を開けなかったわ。別の写真で試してみて。');
        };
        img.src = url;
    }

    // ---------- 顔の位置を自動で合わせる（端末内の顔検出） ----------
    // MediaPipe Face Detector を、このサイトに置いた固定版（../vendor/）から読む。外部 CDN には頼らない。
    // 写真はこの端末の中で調べるだけで、どこにも送らない（利用状況ログの送信も止めてある。vendor の README 参照）。
    // 読み込めない・顔が見つからない・時間がかかりすぎるときは、何もしない（手で合わせる今までの流れのまま）。
    var VISION_BASE = '../vendor/mediapipe-tasks-vision-1.3.0/';
    var detectorPromise = null;
    var alignSeq = 0;

    function loadDetector() {
        if (detectorPromise) return detectorPromise;
        var base = new URL(VISION_BASE, location.href).href;
        detectorPromise = import(base + 'vision_bundle.mjs').then(function (vision) {
            return vision.FilesetResolver.forVisionTasks(base + 'wasm').then(function (files) {
                return vision.FaceDetector.createFromOptions(files, {
                    baseOptions: { modelAssetPath: base + 'models/blaze_face_short_range.tflite', delegate: 'CPU' },
                    runningMode: 'IMAGE',
                    minDetectionConfidence: 0.5
                });
            });
        });
        detectorPromise.catch(function () { detectorPromise = null; });
        return detectorPromise;
    }

    function withTimeout(p, ms) {
        return Promise.race([p, new Promise(function (_, reject) { setTimeout(function () { reject(new Error('timeout')); }, ms); })]);
    }

    // 目・口の位置から枠を決める（見本10人で目と口の目じるしが合う比率）
    function ovalFromKeypoints(kp, w, h) {
        var re = kp[0], le = kp[1], mo = kp[3];
        var ex = (re.x + le.x) / 2 * w, ey = (re.y + le.y) / 2 * h;
        var d = Math.hypot((le.x - re.x) * w, (le.y - re.y) * h);
        var my = mo.y * h;
        if (!(d > 8) || !(my > ey)) return null;
        var ry = (my - ey) / (MOUTH_V - EYE_V);
        var rx = d * 1.22;
        return { cx: (ex + mo.x * w) / 2, cy: ey - EYE_V * ry, rx: rx, ry: ry };
    }

    function autoAlign(canvas) {
        if (typeof window.Promise !== 'function') return;
        var seq = ++alignSeq;
        showMessage('顔の位置をさがしています…');
        withTimeout(loadDetector(), 20000).then(function (detector) {
            if (seq !== alignSeq || state.src !== canvas) return;
            var res = detector.detect(canvas);
            var list = (res && res.detections) || [];
            // いちばん大きい顔を使う
            list.sort(function (a, b) {
                return (b.boundingBox.width * b.boundingBox.height) - (a.boundingBox.width * a.boundingBox.height);
            });
            var face = list[0];
            var o = face && face.keypoints && face.keypoints.length >= 4 ? ovalFromKeypoints(face.keypoints, state.w, state.h) : null;
            if (!o) { showMessage('顔を自動で見つけられなかったの。枠を動かして、目と口に合わせてね。'); return; }
            state.oval = o;
            if (state.step === 'align' && !state.alignTouched) {
                enterView('顔の位置は自動で合わせたわ。加工がずれるときは、下の「枠をあわせ直す」で直せるわよ。');
            } else {
                if (state.step === 'align') drawAlign();
                showMessage('顔の位置を自動で合わせたわ。ずれていたら枠を動かしてね。');
            }
        }).catch(function () {
            if (seq !== alignSeq) return;
            showMessage(null);
        });
    }

    function clearPhoto() {
        alignSeq++;
        if (state.src) { state.src.width = 0; state.src.height = 0; }
        state.src = null; state.oval = null;
        state.menu = null; state.region = null; state.action = null; state.sel = null; state.mask = null;
        var input = $('bs-file');
        if (input) input.value = '';
        hidePopup();
        ['bs-before', 'bs-after', 'bs-align-canvas', 'bs-mark'].forEach(function (id) {
            var c = $(id); if (c) { c.width = 1; c.height = 1; }
        });
        setStep('pick');
        renderMenuInfo();
    }

    // ---------- 画面の切り替え ----------

    function setStep(step, opts) {
        var prev = state.step;
        state.step = step;
        var active = null;
        document.querySelectorAll('[data-bs-step]').forEach(function (el) {
            el.hidden = el.getAttribute('data-bs-step') !== step;
            if (!el.hidden) active = el;
        });
        // お知らせは、いま見ている段のカードの中（見出しの下）に出す。ページの下に出しても気づかれない
        var msg = $('bs-msg');
        if (msg && active) {
            var anchor = active.querySelector('.bs-hint') || active.querySelector('h2');
            if (anchor && anchor.nextSibling !== msg) anchor.parentNode.insertBefore(msg, anchor.nextSibling);
        }
        if (step === 'align') { state.alignTouched = false; drawAlign(); }
        if (step === 'view') render();
        showMessage(opts && opts.message ? opts.message : null);
        // 段が変わったら、そのカードの頭を画面に入れる（PCで写真の下まで流れたままにならないように）
        if (active && prev && prev !== step && active.scrollIntoView) {
            var top = active.getBoundingClientRect().top;
            if (top < 0 || top > window.innerHeight * 0.4) active.scrollIntoView({ block: 'start', behavior: 'smooth' });
        }
    }

    // 部位をえらぶ画面へ（位置あわせのあと、または位置が自動で決まったとき）
    function enterView(message) {
        state.sel = null; state.mask = null; state.region = null; state.action = null;
        if (state.menu && state.menu.kind !== 'card') state.menu = null;
        setStep('view', { message: message });
    }

    function showMessage(text) {
        var el = $('bs-msg');
        if (!el) return;
        el.textContent = text || '';
        el.hidden = !text;
    }

    // ---------- 顔の位置あわせ ----------

    function drawAlign() {
        var c = $('bs-align-canvas');
        if (!c || !state.src) return;
        c.width = state.w; c.height = state.h;
        var g = c.getContext('2d');
        g.drawImage(state.src, 0, 0);
        var o = state.oval;
        g.save();
        g.fillStyle = 'rgba(0,0,0,0.35)';
        g.beginPath();
        g.rect(0, 0, state.w, state.h);
        g.ellipse(o.cx, o.cy, o.rx, o.ry, 0, 0, Math.PI * 2, true);
        g.fill('evenodd');
        g.lineWidth = Math.max(2, state.w / 200);
        g.strokeStyle = '#fff';
        g.setLineDash([10, 8]);
        g.beginPath();
        g.ellipse(o.cx, o.cy, o.rx, o.ry, 0, 0, Math.PI * 2);
        g.stroke();
        // 目・口の目じるし（ここに目と口が来るように枠を合わせてもらう）
        g.setLineDash([]);
        g.strokeStyle = 'rgba(255,255,255,0.9)';
        g.lineWidth = Math.max(1.5, state.w / 320);
        [-EYE_U, EYE_U].forEach(function (eu) {
            g.beginPath();
            g.ellipse(o.cx + eu * o.rx, o.cy + EYE_V * o.ry, o.rx * 0.17, o.ry * 0.045, 0, 0, Math.PI * 2);
            g.stroke();
        });
        g.beginPath();
        g.ellipse(o.cx, o.cy + MOUTH_V * o.ry, o.rx * 0.27, o.ry * 0.05, 0, 0, Math.PI * 2);
        g.stroke();
        g.restore();
        var size = $('bs-oval-size');
        if (size) size.value = String(Math.round((o.rx / state.w) * 100));
    }

    function bindAlignDrag() {
        var c = $('bs-align-canvas');
        if (!c) return;
        var dragging = null;
        function toImg(e) {
            var r = c.getBoundingClientRect();
            return { x: (e.clientX - r.left) * (state.w / r.width), y: (e.clientY - r.top) * (state.h / r.height) };
        }
        c.addEventListener('pointerdown', function (e) {
            if (!state.oval) return;
            c.setPointerCapture(e.pointerId);
            var p = toImg(e);
            dragging = { x: p.x, y: p.y, cx: state.oval.cx, cy: state.oval.cy };
            state.alignTouched = true;
        });
        c.addEventListener('pointermove', function (e) {
            if (!dragging) return;
            var p = toImg(e);
            state.oval.cx = dragging.cx + (p.x - dragging.x);
            state.oval.cy = dragging.cy + (p.y - dragging.y);
            drawAlign();
        });
        ['pointerup', 'pointercancel'].forEach(function (t) {
            c.addEventListener(t, function () { dragging = null; });
        });
        var size = $('bs-oval-size');
        if (size) size.addEventListener('input', function () {
            if (!state.oval) return;
            state.alignTouched = true;
            var rx = (parseInt(size.value, 10) / 100) * state.w;
            state.oval.ry = state.oval.ry * (rx / state.oval.rx);
            state.oval.rx = rx;
            drawAlign();
        });
    }

    // ---------- 加工（すべて端末内の canvas 計算） ----------

    // 枠の中での目・口の位置（位置あわせの目じるしと同じ値）
    var EYE_U = 0.33, EYE_V = -0.2, MOUTH_V = 0.56;
    var WARP_KINDS = ['lift', 'jaw', 'chin', 'eyes', 'lips'];

    // 髪を濃く見せる加工。えらんだ範囲で、すぐ上の髪を少し下へ写して重ねる（本物の髪の質感のまま生えぎわが下がって見える）。
    // 写した画素が今の画素より暗いとき（＝髪を足すときだけ）重ねる
    function hairFill(img, o, s, mask) {
        var w = img.width, h = img.height, src = img.data;
        var out = new ImageData(w, h), dst = out.data;
        var tmp = new Uint8ClampedArray(4);
        for (var y = 0; y < h; y++) {
            for (var x = 0; x < w; x++) {
                var i = (y * w + x) * 4;
                var mk = mask ? mask[y * w + x] : 0;
                dst[i] = src[i]; dst[i + 1] = src[i + 1]; dst[i + 2] = src[i + 2]; dst[i + 3] = src[i + 3];
                if (mk < 0.01) continue;
                var shift = mk * o.ry * 0.16 * s;
                sampleBilinear(src, w, h, x, y - shift, tmp, 0);
                var lNow = src[i] * 0.3 + src[i + 1] * 0.59 + src[i + 2] * 0.11;
                var lUp = tmp[0] * 0.3 + tmp[1] * 0.59 + tmp[2] * 0.11;
                var a = Math.min(1, mk * 1.3) * Math.max(0, Math.min(1, (lNow - lUp) / 25));
                dst[i] = src[i] * (1 - a) + tmp[0] * a;
                dst[i + 1] = src[i + 1] * (1 - a) + tmp[1] * a;
                dst[i + 2] = src[i + 2] * (1 - a) + tmp[2] * a;
            }
        }
        return out;
    }

    function gauss(d, s) { return Math.exp(-(d * d) / (2 * s * s)); }

    // 箱型ぼかし（横→縦）。肌をなめらかにするのに使う
    function boxBlur(data, w, h, r) {
        var out = new Uint8ClampedArray(data.length);
        var tmp = new Float32Array(data.length);
        var x, y, k, i, acc0, acc1, acc2, n;
        for (y = 0; y < h; y++) {
            for (x = 0; x < w; x++) {
                acc0 = acc1 = acc2 = 0; n = 0;
                for (k = -r; k <= r; k++) {
                    var xx = x + k; if (xx < 0 || xx >= w) continue;
                    i = (y * w + xx) * 4; acc0 += data[i]; acc1 += data[i + 1]; acc2 += data[i + 2]; n++;
                }
                i = (y * w + x) * 4; tmp[i] = acc0 / n; tmp[i + 1] = acc1 / n; tmp[i + 2] = acc2 / n; tmp[i + 3] = data[i + 3];
            }
        }
        for (y = 0; y < h; y++) {
            for (x = 0; x < w; x++) {
                acc0 = acc1 = acc2 = 0; n = 0;
                for (k = -r; k <= r; k++) {
                    var yy = y + k; if (yy < 0 || yy >= h) continue;
                    i = (yy * w + x) * 4; acc0 += tmp[i]; acc1 += tmp[i + 1]; acc2 += tmp[i + 2]; n++;
                }
                i = (y * w + x) * 4; out[i] = acc0 / n; out[i + 1] = acc1 / n; out[i + 2] = acc2 / n; out[i + 3] = data[i + 3];
            }
        }
        return out;
    }

    function sampleBilinear(src, w, h, fx, fy, out, oi) {
        if (fx < 0) fx = 0; if (fy < 0) fy = 0;
        if (fx > w - 1.001) fx = w - 1.001; if (fy > h - 1.001) fy = h - 1.001;
        var x0 = fx | 0, y0 = fy | 0, ax = fx - x0, ay = fy - y0;
        var i00 = (y0 * w + x0) * 4, i10 = i00 + 4, i01 = i00 + w * 4, i11 = i01 + 4;
        for (var c = 0; c < 4; c++) {
            var top = src[i00 + c] * (1 - ax) + src[i10 + c] * ax;
            var bot = src[i01 + c] * (1 - ax) + src[i11 + c] * ax;
            out[oi + c] = top * (1 - ay) + bot * ay;
        }
    }

    // 形を動かす加工（ハイフ＝引き上げ、エラ＝細く）。出力の各点が元画像のどこを読むかを決める
    function warp(img, o, kind, s, mask) {
        var w = img.width, h = img.height, src = img.data;
        var out = new ImageData(w, h);
        var dst = out.data;
        for (var y = 0; y < h; y++) {
            var v = (y - o.cy) / o.ry;
            for (var x = 0; x < w; x++) {
                var u = (x - o.cx) / o.rx;
                var au = Math.abs(u), sx = 0, sy = 0;
                var mk = mask ? mask[y * w + x] : 1;
                var side = u > 0 ? 1 : -1;
                if (mask && mk < 0.01) {
                    // えらんだ範囲の外は動かさない
                } else if (mask && kind === 'lift') {
                    sy = mk * 0.07 * o.ry * s;
                    sx = side * mk * 0.02 * o.rx * s;
                } else if (mask && kind === 'jaw') {
                    sx = side * mk * 0.09 * o.rx * s;
                } else if (mask && kind === 'chin') {
                    sy = mk * 0.07 * o.ry * s;
                    sx = side * mk * 0.02 * o.rx * s;
                } else if (kind === 'lift') {
                    // ほお下〜あご先の外側ほど上へ（中心の目・鼻・口はほぼ動かさない）
                    var lw = gauss(v - 0.72, 0.32) * gauss(au - 0.78, 0.38) * (au > 0.2 ? 1 : au / 0.2);
                    sy = lw * 0.12 * o.ry * s;           // 下側を読む＝絵が上へ動く
                    sx = (u > 0 ? 1 : -1) * lw * 0.045 * o.rx * s; // 少し内側へ寄せる
                } else if (kind === 'jaw') {
                    var jw = gauss(v - 0.62, 0.26) * gauss(au - 0.95, 0.28);
                    sx = (u > 0 ? 1 : -1) * jw * 0.13 * o.rx * s; // 外側を読む＝輪郭が内側へ
                } else if (kind === 'chin') {
                    // あご先〜あご下を少し上へ、フェイスライン下半分を少し内側へ
                    var cw = gauss(v - 1.0, 0.22) * gauss(u, 0.55);
                    var sw = gauss(v - 0.8, 0.22) * gauss(au - 0.85, 0.3);
                    sy = cw * 0.07 * o.ry * s;
                    sx = (u > 0 ? 1 : -1) * sw * 0.06 * o.rx * s;
                } else if (kind === 'eyes' || kind === 'lips') {
                    // 目（左右）や唇のまわりを少しだけ拡大（中心へ寄せて読む）
                    var centers = kind === 'eyes'
                        ? [[-EYE_U, EYE_V], [EYE_U, EYE_V]]
                        : [[0, MOUTH_V]];
                    var R = kind === 'eyes' ? 0.2 : 0.24, k = kind === 'eyes' ? 0.16 : 0.2;
                    for (var ci = 0; ci < centers.length; ci++) {
                        var du = u - centers[ci][0], dv = (v - centers[ci][1]) * (o.ry / o.rx);
                        if (kind === 'lips') dv *= 1.6;
                        var f = gauss(Math.sqrt(du * du + dv * dv), R) * k * s;
                        sx -= du * f * o.rx * mk;
                        sy -= (v - centers[ci][1]) * f * o.ry * mk;
                    }
                }
                var oi = (y * w + x) * 4;
                if (sx === 0 && sy === 0) {
                    dst[oi] = src[oi]; dst[oi + 1] = src[oi + 1]; dst[oi + 2] = src[oi + 2]; dst[oi + 3] = src[oi + 3];
                } else {
                    sampleBilinear(src, w, h, x + sx, y + sy, dst, oi);
                }
            }
        }
        return out;
    }

    // 肌の質感の加工（表情じわ＝おでこ・眉間・目じり、メソガン＝顔全体をなめらか・明るめ）
    function smooth(img, o, kind, s, mask) {
        var w = img.width, h = img.height, src = img.data;
        var r = Math.max(2, Math.round(o.rx / 22));
        var blur = boxBlur(boxBlur(src, w, h, r), w, h, r);
        var out = new ImageData(w, h), dst = out.data;
        for (var y = 0; y < h; y++) {
            var v = (y - o.cy) / o.ry;
            for (var x = 0; x < w; x++) {
                var u = (x - o.cx) / o.rx, au = Math.abs(u);
                var inFace = Math.max(0, Math.min(1, (1 - Math.sqrt(u * u + v * v)) * 6))
                    * Math.max(0, Math.min(1, (v + 0.8) * 6)); // 上のほう（髪の生えぎわ）は触らない
                // 目・眉・口・小鼻は残す（ぼかすと別人に見えるため）
                var keep = Math.min(1,
                    gauss(v - EYE_V, 0.07) * gauss(au - EYE_U, 0.17) * 1.6 +
                    gauss(v + 0.4, 0.06) * gauss(au - 0.3, 0.2) * 1.6 +
                    gauss(v - MOUTH_V, 0.07) * gauss(u, 0.24) * 1.6 +
                    gauss(v - 0.27, 0.06) * gauss(u, 0.14));
                var m = 0, lift = 0;
                if (kind === 'nasolabial') {
                    var nl = gauss(v - 0.38, 0.13) * gauss(au - 0.3, 0.09);
                    m = Math.min(1, nl * 1.6) * inFace;
                    lift = nl * 14 * s;
                } else if (kind === 'spot') {
                    m = inFace * (1 - keep); // 下で「まわりより少し暗い点」だけをならす
                } else if (kind === 'wrinkle') {
                    var forehead = gauss(v + 0.66, 0.11) * gauss(u, 0.5);
                    var glabella = gauss(v + 0.35, 0.05) * gauss(u, 0.07);
                    var crow = gauss(v - EYE_V, 0.08) * gauss(au - 0.8, 0.08);
                    m = Math.min(1, (forehead + glabella + crow) * 1.4) * inFace * (1 - keep);
                } else {
                    m = inFace * (1 - keep) * 0.75;
                    lift = inFace * 10 * s;
                }
                if (mask) {
                    // えらんだ範囲だけ。目・眉・口は残す
                    var mm = mask[y * w + x];
                    m = mm * inFace * (1 - keep) * (kind === 'nasolabial' ? 1 : 0.85);
                    lift = kind === 'nasolabial' ? mm * 12 * s : (kind === 'spot' ? 0 : mm * inFace * 8 * s);
                }
                var a = Math.min(1, m * s * 2.2);
                var i = (y * w + x) * 4;
                // 髪のふち・まつ毛など、まわりとの差が大きいところはぼかさない（小じわの差は 20 前後）
                var edge = Math.abs(src[i] + src[i + 1] + src[i + 2] - blur[i] - blur[i + 1] - blur[i + 2]) / 3;
                a *= Math.max(0, Math.min(1, (55 - edge) / 25));
                if (kind === 'spot') {
                    var dark = (blur[i] + blur[i + 1] + blur[i + 2] - src[i] - src[i + 1] - src[i + 2]) / 3;
                    // 少しだけ暗い点（しみ・色むら）が対象。くっきり暗いもの（まつ毛・髪など）は残す
                    var spotW = Math.max(0, Math.min(1, (dark - 2) / 8)) * Math.max(0, Math.min(1, (32 - dark) / 12));
                    a = Math.min(1, m * s * 2.4 * spotW);
                    lift = (mask ? mask[y * w + x] : 1) * inFace * 5 * s;
                }
                dst[i] = src[i] * (1 - a) + blur[i] * a + lift;
                dst[i + 1] = src[i + 1] * (1 - a) + blur[i + 1] * a + lift;
                dst[i + 2] = src[i + 2] * (1 - a) + blur[i + 2] * a + lift * 0.8;
                dst[i + 3] = src[i + 3];
            }
        }
        return out;
    }

    // 二重のラインを薄く描き足す（目の上のやわらかい影）
    function drawCrease(g, o, s) {
        g.save();
        g.strokeStyle = 'rgba(110,62,48,' + (0.25 + 0.5 * s) + ')';
        g.lineWidth = Math.max(1.5, o.rx * 0.018);
        g.lineCap = 'round';
        g.filter = 'blur(' + Math.max(0.6, o.rx * 0.006) + 'px)';
        [-1, 1].forEach(function (side) {
            var ex = o.cx + side * EYE_U * o.rx, ey = o.cy + EYE_V * o.ry;
            var hw = o.rx * 0.2, up = o.ry * 0.075;
            g.beginPath();
            g.moveTo(ex - hw * 0.95, ey - up * 0.2);
            g.quadraticCurveTo(ex, ey - up * 1.55, ex + hw * 0.95, ey - up * 0.2);
            g.stroke();
        });
        g.restore();
    }

    function stampLabel(g, w, h) {
        var fs = Math.max(11, Math.round(w / 40));
        var lines = ['加工イメージ', '効果の予測ではありません'];
        g.save();
        g.font = '700 ' + fs + 'px "Noto Sans JP", sans-serif';
        var tw = Math.max(g.measureText(lines[0]).width, g.measureText(lines[1]).width);
        var pad = fs * 0.5, bh = fs * 2.4 + pad * 2;
        g.fillStyle = 'rgba(40,30,25,0.62)';
        g.fillRect(w - tw - pad * 3, h - bh - pad, tw + pad * 2, bh);
        g.fillStyle = '#fff';
        g.textBaseline = 'top';
        g.textAlign = 'right';
        g.fillText(lines[0], w - pad * 2, h - bh);
        g.fillText(lines[1], w - pad * 2, h - bh + fs * 1.3);
        g.restore();
    }

    function render() {
        var menu = state.menu;
        var before = $('bs-before'), after = $('bs-after');
        renderMenuInfo();
        renderChoice();
        var stage = $('bs-stage');
        var isCard = menu && menu.kind === 'card';
        if (stage) stage.hidden = isCard || !state.src;
        $('bs-modes').hidden = !menu || isCard;
        if (isCard || !state.src) return;
        before.width = after.width = state.w;
        before.height = after.height = state.h;
        var bg = before.getContext('2d');
        bg.drawImage(state.src, 0, 0);
        var ag = after.getContext('2d');
        if (!menu) {
            ag.drawImage(state.src, 0, 0);
            setMode('mark');
            drawMarkOverlay();
            return;
        }
        var base = state.src.getContext('2d').getImageData(0, 0, state.w, state.h);
        var s = state.strength * STRENGTH_CAP;
        if (menu.kind === 'hair' && !state.mask) {
            // メニューから選んだときは生えぎわ全体
            state.sel = { type: 'region', region: REGIONS[0], u: 0 };
            buildMask();
            drawMarkOverlay();
        }
        var res = menu.kind === 'hair'
            ? hairFill(base, state.oval, s, state.mask)
            : WARP_KINDS.indexOf(menu.kind) >= 0
                ? warp(base, state.oval, menu.kind, s, state.mask)
                : smooth(base, state.oval, menu.kind, s, state.mask);
        ag.putImageData(res, 0, 0);
        if (menu.kind === 'eyes') drawCrease(ag, state.oval, s);
        stampLabel(ag, state.w, state.h);
        bg.save();
        var fs = Math.max(12, Math.round(state.w / 34));
        bg.font = '700 ' + fs + 'px "Noto Sans JP", sans-serif';
        bg.fillStyle = 'rgb(255 255 255 / 85%)';
        bg.fillRect(fs * 0.5, state.h - fs * 2.5, bg.measureText('いまの写真').width + fs, fs * 2);
        bg.fillStyle = '#3a2a22';
        bg.textBaseline = 'top';
        bg.fillText('いまの写真', fs, state.h - fs * 2);
        bg.restore();
        drawMarkOverlay();
    }

    // ---------- 部位をえらぶ（クリック・タップ／長押しで範囲が広がる／なぞる） ----------

    function toUV(p) {
        var o = state.oval;
        return { u: (p.x - o.cx) / o.rx, v: (p.y - o.cy) / o.ry };
    }

    function classify(p) {
        var q = toUV(p);
        if (q.u * q.u + q.v * q.v > 1.6) return WHOLE_FACE;
        var best = null, bestD = Infinity;
        REGIONS.forEach(function (r) {
            var su = r.mirror ? Math.abs(q.u) : q.u;
            var du = (su - r.shape[0]) / r.shape[2], dv = (q.v - r.shape[1]) / r.shape[3];
            var d = du * du + dv * dv;
            if (d < bestD) { bestD = d; best = r; }
        });
        return bestD <= 9 ? best : WHOLE_FACE;
    }

    // 範囲を描く（mask を作るときと、画面に印を出すときの両方で使う）
    function paintSelection(g, fill) {
        var o = state.oval, sel = state.sel;
        if (!sel) return;
        g.fillStyle = fill; g.strokeStyle = fill;
        g.lineCap = 'round'; g.lineJoin = 'round';
        var sides = state.mirror && (sel.type !== 'region' || (sel.region && sel.region.mirror)) ? [false, true] : [false];
        sides.forEach(function (flip) {
            g.save();
            if (flip) { g.translate(o.cx * 2, 0); g.scale(-1, 1); }
            if (sel.type === 'region') {
                var r = sel.region;
                if (r.id === 'whole') {
                    g.beginPath(); g.ellipse(o.cx, o.cy, o.rx * 0.95, o.ry * 0.95, 0, 0, Math.PI * 2); g.fill();
                } else {
                    // タップした側に描く（左右両方のときは反対側にも）
                    var side = sel.u < 0 ? -1 : 1;
                    var cu = r.mirror ? side * r.shape[0] : r.shape[0];
                    g.beginPath();
                    g.ellipse(o.cx + cu * o.rx, o.cy + r.shape[1] * o.ry, r.shape[2] * o.rx, r.shape[3] * o.ry, 0, 0, Math.PI * 2);
                    g.fill();
                }
            } else if (sel.type === 'circle') {
                g.beginPath(); g.arc(sel.x, sel.y, sel.r, 0, Math.PI * 2); g.fill();
            } else if (sel.type === 'stroke') {
                g.lineWidth = o.rx * 0.3;
                g.beginPath();
                sel.points.forEach(function (pt, i) { if (i) g.lineTo(pt.x, pt.y); else g.moveTo(pt.x, pt.y); });
                if (sel.points.length === 1) g.lineTo(sel.points[0].x + 0.1, sel.points[0].y);
                g.stroke();
            }
            g.restore();
        });
    }

    function buildMask() {
        if (!state.sel) { state.mask = null; return; }
        var w = state.w, h = state.h;
        var c = document.createElement('canvas');
        c.width = w; c.height = h;
        var g = c.getContext('2d');
        paintSelection(g, '#fff');
        var data = g.getImageData(0, 0, w, h).data;
        var r = Math.max(2, Math.round(state.oval.rx * 0.06));
        var soft = boxBlur(boxBlur(data, w, h, r), w, h, r);
        var mask = new Float32Array(w * h);
        for (var i = 0; i < w * h; i++) mask[i] = soft[i * 4 + 3] / 255 * (soft[i * 4] / 255);
        state.mask = mask;
        c.width = 0; c.height = 0;
    }

    function drawMarkOverlay(live) {
        var c = $('bs-mark');
        if (!c || !state.src) return;
        if (c.width !== state.w || c.height !== state.h) { c.width = state.w; c.height = state.h; }
        var g = c.getContext('2d');
        g.clearRect(0, 0, c.width, c.height);
        if (live) { state.sel = live; state.showMark = true; }
        // えらんだ後は印を消して、加工の結果が見えるようにする
        if (state.showMark && state.sel) {
            // えらんだ場所にフォーカス: まわりを暗くして、えらんだ場所だけ明るく残す
            g.fillStyle = 'rgb(20 14 12 / 42%)';
            g.fillRect(0, 0, c.width, c.height);
            g.globalCompositeOperation = 'destination-out';
            paintSelection(g, '#000');
            g.globalCompositeOperation = 'source-over';
            paintSelection(g, 'rgb(232 106 140 / 16%)');
        }
        renderPartButtons();
    }

    function renderPartButtons() {
        var cur = state.sel && state.sel.type === 'region' && state.region ? state.region.id : null;
        document.querySelectorAll('[data-bs-part]').forEach(function (b) {
            b.setAttribute('aria-pressed', b.getAttribute('data-bs-part') === cur ? 'true' : 'false');
        });
    }

    // 部位のボタンから選ぶ（写真をタップしたのと同じ流れ。左右がある部位は両側を囲む）
    function selectPart(id) {
        var r = regionById(id);
        if (!r || !state.oval) return;
        if (state.mode !== 'mark') setMode('mark');
        state.region = r;
        state.sel = { type: 'region', region: r, u: 1 };
        state.showMark = true;
        drawMarkOverlay();
        var stage = $('bs-stage');
        var sr = stage.getBoundingClientRect();
        var o = state.oval;
        var cu = r.shape ? (r.mirror ? Math.abs(r.shape[0]) : r.shape[0]) : 0;
        var cv = r.shape ? r.shape[1] + r.shape[3] : 0.3;
        var x = sr.left + (o.cx + cu * o.rx) / state.w * sr.width;
        var y = sr.top + (o.cy + cv * o.ry) / state.h * sr.height;
        showPopup(x, y);
    }

    function showPopup(clientX, clientY) {
        var stage = $('bs-stage'), pop = $('bs-pop');
        var r = state.region;
        $('bs-pop-title').textContent = r.name + 'に、なにをする？';
        var wrap = $('bs-pop-actions');
        wrap.innerHTML = '';
        r.actions.forEach(function (act) {
            var b = document.createElement('button');
            b.type = 'button';
            b.className = 'bs-pop__btn';
            b.textContent = act[0];
            b.addEventListener('click', function (e) {
                e.stopPropagation();
                chooseAction(act);
            });
            wrap.appendChild(b);
        });
        var mirrorRow = $('bs-mirror-row');
        mirrorRow.hidden = state.sel.type === 'region' && !r.mirror;
        pop.hidden = false;
        var sr = stage.getBoundingClientRect();
        var x = clientX - sr.left, y = clientY - sr.top;
        var pw = pop.offsetWidth, ph = pop.offsetHeight;
        x = Math.max(6, Math.min(sr.width - pw - 6, x - pw / 2));
        y = y + 18 + ph < sr.height ? y + 18 : Math.max(6, y - ph - 18);
        pop.style.left = x + 'px';
        pop.style.top = y + 'px';
    }

    function hidePopup() { var pop = $('bs-pop'); if (pop) pop.hidden = true; }

    function chooseAction(act) {
        state.action = act;
        state.menu = menuById(act[1][0]);
        state.showMark = false;
        hidePopup();
        buildMask();
        render();
    }

    // 「おでこ：シワを目立たなく」と、そのやり方の候補（料金のわかるメニュー優先）
    function renderChoice() {
        renderPartButtons();
        var box = $('bs-choice');
        if (!box) return;
        if (!state.region || !state.action || !state.menu) { box.hidden = true; return; }
        box.hidden = false;
        $('bs-choice-title').textContent = state.region.name + '：' + state.action[0];
        var wrap = $('bs-choice-menus');
        wrap.innerHTML = '';
        state.action[1].forEach(function (id) {
            var m = menuById(id);
            var b = document.createElement('button');
            b.type = 'button';
            b.className = 'bs-chip';
            b.setAttribute('aria-pressed', m === state.menu ? 'true' : 'false');
            b.textContent = m.name.replace('（ボツラックス）', '') + (m.group === 'partner' ? '（料金あり）' : '');
            b.addEventListener('click', function () { state.menu = m; render(); });
            wrap.appendChild(b);
        });
    }

    function setMode(mode) {
        state.mode = mode;
        var stage = $('bs-stage');
        stage.setAttribute('data-mode', mode);
        document.querySelectorAll('[data-bs-mode]').forEach(function (b) {
            b.setAttribute('aria-pressed', b.getAttribute('data-bs-mode') === mode ? 'true' : 'false');
        });
        if (mode === 'mark') { $('bs-after').style.clipPath = 'none'; hidePopup(); }
        else { setComparePos(state.comparePos == null ? 0.5 : state.comparePos); hidePopup(); }
    }

    function setComparePos(p) {
        p = Math.max(0, Math.min(1, p));
        state.comparePos = p;
        $('bs-after').style.clipPath = 'inset(0 0 0 ' + (p * 100) + '%)';
        $('bs-handle').style.left = (p * 100) + '%';
    }

    function yen(n) { return n.toLocaleString('ja-JP') + '円'; }

    function renderMenuInfo() {
        var m = state.menu;
        var info = $('bs-info');
        if (info) info.hidden = !m;
        var strengthRow0 = $('bs-strength-row');
        if (!m) {
            $('bs-tanu-text').textContent = state.step === 'view' ? TANU_START : TANU_PICK;
            if (strengthRow0) strengthRow0.hidden = true;
            document.querySelectorAll('[data-bs-menu]').forEach(function (b) { b.setAttribute('aria-pressed', 'false'); });
            renderConsult();
            renderCare();
            return;
        }
        $('bs-menu-name').textContent = m.name;
        $('bs-menu-price').textContent = m.group === 'partner'
            ? yen(m.price) + '（税込・目安）'
            : '料金はクリニックによって異なります';
        $('bs-menu-price').className = 'bs-info__price' + (m.group === 'partner' ? ' bs-info__price--partner' : '');
        $('bs-menu-what').textContent = m.what;
        var imgNote = $('bs-menu-image');
        imgNote.textContent = m.kind === 'card' ? '' : m.image + ' 実際の仕上がりや変化を示すものではありません。';
        imgNote.hidden = m.kind === 'card';
        var risks = $('bs-menu-risks');
        risks.innerHTML = '';
        m.risks.forEach(function (t) {
            var li = document.createElement('li'); li.textContent = t; risks.appendChild(li);
        });
        $('bs-tanu-text').textContent = m.tanu;
        document.querySelectorAll('[data-bs-menu]').forEach(function (b) {
            b.setAttribute('aria-pressed', b.getAttribute('data-bs-menu') === m.id ? 'true' : 'false');
        });
        var strengthRow = $('bs-strength-row');
        if (strengthRow) strengthRow.hidden = m.kind === 'card';
        renderConsult();
        renderCare();
    }

    // ---------- 先生への相談（LINE）。見たイメージの内容を文字のメモにして渡す ----------
    // 写真は渡さない。コピーするのは「どこを・何のために・どのメニューを見たか」の文字だけ。
    var LINE_APP_URL = 'https://lin.ee/u1sFh3Vm';

    function consultMemo() {
        var m = state.menu;
        if (!m) return '';
        var what = state.region && state.action
            ? state.region.name + 'の「' + state.action[0] + '」'
            : '';
        var name = m.name.replace('（ボツラックス）', '');
        return 'アプリの施術イメージで' + (what ? what + 'を見て、' : '') + '「' + name + '」が気になりました。'
            + '自分に合うか、リスクやダウンタイム、費用を教えてください。';
    }

    function renderConsult() {
        var m = state.menu;
        var lead = m
            ? (state.region && state.action ? state.region.name + 'の「' + state.action[0] + '」が気になったら、' : '')
                + '「' + m.name.replace('（ボツラックス）', '') + '」が自分に合うか、先生に聞いてみよう。'
            : '';
        document.querySelectorAll('[data-bs-consult-box]').forEach(function (box) {
            box.hidden = !m;
            var p = box.querySelector('[data-bs-consult-lead]');
            if (p) p.textContent = lead;
        });
    }

    function openConsult() {
        var memo = consultMemo();
        var go = function (copied) {
            showMessage(copied
                ? '相談メモをコピーしたわ。LINEのトークに貼りつけて送ってね。'
                : 'LINEで「' + (state.menu ? state.menu.name : '施術') + 'について聞きたい」と送ってね。');
            var url = (typeof lineAppLikely === 'function' && lineAppLikely()) ? LINE_APP_URL : '../line/';
            setTimeout(function () { location.href = url; }, 900);
        };
        if (memo && typeof yeCopyText === 'function') yeCopyText(memo).then(go, function () { go(false); });
        else go(false);
    }

    function renderMenuButtons() {
        [['partner', 'bs-menus-partner'], ['other', 'bs-menus-other']].forEach(function (pair) {
            var wrap = $(pair[1]);
            wrap.innerHTML = '';
            MENUS.filter(function (m) { return m.group === pair[0]; }).forEach(function (m) {
                var b = document.createElement('button');
                b.type = 'button';
                b.className = 'bs-menu-btn' + (m.kind === 'card' ? ' bs-menu-btn--card' : '');
                b.setAttribute('data-bs-menu', m.id);
                b.innerHTML = '<span class="bs-menu-btn__name"></span><span class="bs-menu-btn__price"></span>';
                b.querySelector('.bs-menu-btn__name').textContent = m.name.replace('（ボツラックス）', '');
                b.querySelector('.bs-menu-btn__price').textContent = m.group === 'partner'
                    ? yen(m.price) + (m.kind === 'card' ? '・説明のみ' : '')
                    : 'イメージ';
                b.addEventListener('click', function () {
                    state.menu = m;
                    state.region = null; state.action = null; state.sel = null; state.mask = null;
                    if (state.step === 'view') render(); else renderMenuInfo();
                });
                wrap.appendChild(b);
            });
        });
    }

    // 写真の上の操作。mark: クリック・タップで部位、長押しで広がる丸、ドラッグでなぞる。compare: 左右スライダー
    function bindStage() {
        var stage = $('bs-stage');
        if (!stage) return;
        var press = null, timer = null;
        var HOLD_MS = 280, MOVE_PX = 8;

        function toImg(e) {
            var r = stage.getBoundingClientRect();
            return { x: (e.clientX - r.left) * (state.w / r.width), y: (e.clientY - r.top) * (state.h / r.height) };
        }
        function growRadius(ms) {
            var t = Math.min(1, Math.max(0, (ms - HOLD_MS) / 1600));
            return state.oval.rx * (0.12 + 0.6 * t);
        }
        function tick() {
            if (!press || press.kind !== 'hold') return;
            var r = growRadius(Date.now() - press.t0);
            drawMarkOverlay({ type: 'circle', x: press.p.x, y: press.p.y, r: r, u: toUV(press.p).u });
            timer = requestAnimationFrame(tick);
        }

        stage.addEventListener('contextmenu', function (e) { e.preventDefault(); });
        stage.addEventListener('pointerdown', function (e) {
            if (!state.src || e.target.closest('.bs-pop')) return;
            stage.setPointerCapture(e.pointerId);
            if (state.mode === 'compare') {
                press = { kind: 'compare' };
                var r0 = stage.getBoundingClientRect();
                setComparePos((e.clientX - r0.left) / r0.width);
                return;
            }
            hidePopup();
            var p = toImg(e);
            press = { kind: 'tap', p: p, cx: e.clientX, cy: e.clientY, t0: Date.now(), points: [p] };
            setTimeout(function () {
                if (press && press.kind === 'tap') { press.kind = 'hold'; tick(); }
            }, HOLD_MS);
        });
        stage.addEventListener('pointermove', function (e) {
            if (!press) return;
            if (press.kind === 'compare') {
                var r0 = stage.getBoundingClientRect();
                setComparePos((e.clientX - r0.left) / r0.width);
                return;
            }
            var moved = Math.hypot(e.clientX - press.cx, e.clientY - press.cy) > MOVE_PX;
            if (press.kind === 'tap' && moved) press.kind = 'stroke';
            if (press.kind === 'stroke') {
                press.points.push(toImg(e));
                drawMarkOverlay({ type: 'stroke', points: press.points, u: toUV(press.p).u });
            }
            press.lastX = e.clientX; press.lastY = e.clientY;
        });
        function end(e) {
            if (!press) return;
            var pr = press; press = null;
            if (timer) cancelAnimationFrame(timer);
            if (pr.kind === 'compare') return;
            var center = pr.p;
            if (pr.kind === 'stroke') {
                var sx = 0, sy = 0;
                pr.points.forEach(function (q) { sx += q.x; sy += q.y; });
                center = { x: sx / pr.points.length, y: sy / pr.points.length };
            }
            state.region = classify(center);
            var u = toUV(center).u;
            if (pr.kind === 'tap') state.sel = { type: 'region', region: state.region, u: u };
            else if (pr.kind === 'hold') state.sel = { type: 'circle', x: pr.p.x, y: pr.p.y, r: growRadius(Date.now() - pr.t0), u: u };
            else state.sel = { type: 'stroke', points: pr.points, u: u };
            state.showMark = true;
            drawMarkOverlay();
            showPopup(e.clientX, e.clientY);
        }
        stage.addEventListener('pointerup', end);
        stage.addEventListener('pointercancel', function () { press = null; if (timer) cancelAnimationFrame(timer); drawMarkOverlay(); });

        document.querySelectorAll('[data-bs-mode]').forEach(function (b) {
            b.addEventListener('click', function () { setMode(b.getAttribute('data-bs-mode')); });
        });
        var parts = $('bs-parts');
        if (parts) {
            PART_BUTTONS.forEach(function (pb) {
                var b = document.createElement('button');
                b.type = 'button';
                b.className = 'bs-part';
                b.setAttribute('data-bs-part', pb[0]);
                b.setAttribute('aria-pressed', 'false');
                b.textContent = pb[1];
                b.addEventListener('click', function () { selectPart(pb[0]); });
                parts.appendChild(b);
            });
        }
        $('bs-mirror').addEventListener('change', function (e) {
            state.mirror = e.target.checked;
            drawMarkOverlay();
            if (state.menu && state.action) { buildMask(); render(); }
        });
        $('bs-pop-close').addEventListener('click', function (e) {
            e.stopPropagation(); hidePopup(); state.showMark = false; drawMarkOverlay();
        });
    }

    // 見本の顔（AIで作った実在しない人）。oval は枠の位置 [cx, cy, rx, ry]（画像の幅・高さに対する割合）。
    // 値は同梱の顔検出（autoAlign と同じ計算）で出したもの
    var SAMPLES = [
        { sex: '女性', age: '20代', src: '../images/beauty-sim/sample-woman-20.jpg', oval: [0.528, 0.513, 0.345, 0.291] },
        { sex: '女性', age: '30代', src: '../images/beauty-sim/sample-woman-30.jpg', oval: [0.51, 0.51, 0.33, 0.289] },
        { sex: '女性', age: '40代', src: '../images/beauty-sim/sample-woman.jpg', oval: [0.48, 0.48, 0.354, 0.307] },
        { sex: '女性', age: '50代', src: '../images/beauty-sim/sample-woman-50.jpg', oval: [0.499, 0.494, 0.319, 0.279] },
        { sex: '女性', age: '60代', src: '../images/beauty-sim/sample-woman-60.jpg', oval: [0.5, 0.47, 0.329, 0.293] },
        { sex: '男性', age: '20代', src: '../images/beauty-sim/sample-man-20.jpg', oval: [0.508, 0.527, 0.317, 0.284] },
        { sex: '男性', age: '30代', src: '../images/beauty-sim/sample-man-30.jpg', oval: [0.512, 0.524, 0.338, 0.296] },
        { sex: '男性', age: '40代', src: '../images/beauty-sim/sample-man.jpg', oval: [0.501, 0.517, 0.364, 0.33] },
        { sex: '男性', age: '50代', src: '../images/beauty-sim/sample-man-50.jpg', oval: [0.529, 0.512, 0.343, 0.305] },
        { sex: '男性', age: '60代', src: '../images/beauty-sim/sample-man-60.jpg', oval: [0.518, 0.501, 0.353, 0.306] }
    ];

    function renderSamples() {
        var wrap = $('bs-samples');
        if (!wrap) return;
        wrap.innerHTML = '';
        ['女性', '男性'].forEach(function (sex) {
            var list = SAMPLES.filter(function (x) { return x.sex === sex; });
            if (!list.length) return;
            var row = document.createElement('div');
            row.className = 'bs-samples__row';
            var label = document.createElement('span');
            label.className = 'bs-samples__sex';
            label.textContent = sex;
            row.appendChild(label);
            list.forEach(function (x) {
                var b = document.createElement('button');
                b.type = 'button';
                b.className = 'bs-chip';
                b.setAttribute('data-bs-sample', (sex === '女性' ? 'woman' : 'man') + '-' + x.age);
                b.textContent = x.age;
                b.addEventListener('click', function () {
                    loadFromBlobUrl(x.src, { cx: x.oval[0], cy: x.oval[1], rx: x.oval[2], ry: x.oval[3] });
                });
                row.appendChild(b);
            });
            wrap.appendChild(row);
        });
    }

    function init() {
        if (!$('beauty-sim')) return;
        renderMenuButtons();
        renderMenuInfo();
        bindAlignDrag();
        bindStage();

        $('bs-file').addEventListener('change', function (e) {
            var f = e.target.files && e.target.files[0];
            if (!f) return;
            if (!/^image\//.test(f.type)) { showMessage('画像のファイルを選んでね。'); return; }
            loadFromBlobUrl(URL.createObjectURL(f), null);
        });
        renderSamples();
        $('bs-align-ok').addEventListener('click', function () { enterView(); });
        $('bs-realign').addEventListener('click', function () { setStep('align'); });
        document.querySelectorAll('[data-bs-consult]').forEach(function (b) { b.addEventListener('click', openConsult); });
        document.querySelectorAll('[data-bs-clear]').forEach(function (b) {
            b.addEventListener('click', clearPhoto);
        });
        var strength = $('bs-strength');
        strength.addEventListener('change', function () {
            state.strength = parseInt(strength.value, 10) / 100;
            if (state.step === 'view') render();
        });
        // ページを離れるときに写真を消す（戻る操作でキャッシュに残さない）
        window.addEventListener('pagehide', clearPhoto);
        setStep('pick');
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();

    window.BeautySim = { MENUS: MENUS };
})();
