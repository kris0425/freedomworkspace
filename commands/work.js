import { SlashCommandBuilder } from 'discord.js';
import { addBalance, formatMoney } from '../utils/store.js';
import { isInPrison } from '../utils/prison.js';
import { getLastWorkTime, setLastWorkTime } from '../utils/workCooldown.js';
import { getGame } from '../utils/game-settings.js';

const JOBS = [
  { name: '礦場搬磚', desc: '在礦場當了一整天開司' },
  { name: '公司加班', desc: '在公司當牛馬加班到深夜' },
  { name: '便利商店大夜班', desc: '在超商站了整晚' },
  { name: '外送跑腿', desc: '頂著風雨送了幾十單' },
  { name: '工地搬運', desc: '在工地搬了一整天水泥' },
  { name: '餐廳洗碗', desc: '洗到手都泡皺了' },
  { name: '快遞配送', desc: '跑遍全城送包裹' },
  { name: '倉庫理貨', desc: '在倉庫搬了一整天貨' },
  { name: '工地綁鐵', desc: '頂著大太陽綁鋼筋' },
  { name: '夜市擺攤', desc: '在夜市叫賣一整晚' },
  { name: '加油站加油', desc: '聞了一整天汽油味' },
  { name: '超市補貨', desc: '把貨架補到滿出來' },
  { name: '飯店房務', desc: '打掃了二十幾間房' },
  { name: '工地打石', desc: '拿著電鑽震到手麻' },
  { name: '菜市場叫賣', desc: '嗓子都喊啞了' },
  { name: '物流揀貨', desc: '在倉庫裡來回跑斷腿' },
  { name: '客服接線', desc: '被奧客罵了一整天' },
  { name: '保全巡邏', desc: '巡了整棟大樓好幾輪' },
  { name: '清潔打掃', desc: '把廁所刷到發亮' },
  { name: '搬家公司', desc: '扛著冰箱爬了五層樓' },
  { name: '早餐店煎蛋', desc: '被油噴到滿手疤' },
  { name: '飲料店搖茶', desc: '搖到手腕發炎' },
  { name: '炸雞店炸雞', desc: '被油燙了好幾個水泡' },
  { name: '麵包店學徒', desc: '揉麵糰揉到天亮' },
  { name: '洗車打蠟', desc: '曬到差點中暑' },
  { name: '停車場管理', desc: '指揮了上百輛車' },
  { name: '大樓管理員', desc: '收了一整天包裹' },
  { name: '路邊舉牌', desc: '舉著廣告牌站了一整天' },
  { name: '發傳單', desc: '被拒絕了幾百次' },
  { name: '工地焊工', desc: '被電焊閃到眼淚直流' },
  { name: '水電學徒', desc: '鑽了一整天的牆' },
  { name: '油漆粉刷', desc: '聞油漆聞到頭暈' },
  { name: '裝潢木工', desc: '鋸了一整天的木板' },
  { name: '冷氣安裝', desc: '在窗外吊了一下午' },
  { name: '網路牽線', desc: '在天花板裡鑽來鑽去' },
  { name: '搬家司機', desc: '開了整天的貨車' },
  { name: '計程車代班', desc: '在市區繞了無數圈' },
  { name: '貨車司機', desc: '跨縣市跑了一趟' },
  { name: '碼頭搬貨', desc: '搬了一整櫃的貨' },
  { name: '屠宰場分切', desc: '切肉切到手抽筋' },
  { name: '農場採收', desc: '在田裡彎腰了一整天' },
  { name: '養殖場餵食', desc: '餵了幾百頭牲畜' },
  { name: '漁船出海', desc: '在海上晃了一整天' },
  { name: '工廠產線', desc: '重複同一個動作上千次' },
  { name: '工廠包裝', desc: '包到手都起繭' },
  { name: '回收場分類', desc: '在一堆垃圾裡翻找' },
  { name: '殯儀館助理', desc: '幫忙搬了一整天的棺木' },
  { name: '醫院護工', desc: '照顧病患到腰痠背痛' },
  { name: '養老院照護', desc: '陪長輩聊了一整天' },
  { name: '外燴幫廚', desc: '切了幾百斤的菜' },
];

export const data = new SlashCommandBuilder()
  .setName('打工')
  .setDescription('打工賺錢（冷卻 30 分鐘）');

export async function execute(interaction) {
  const uid = String(interaction.user.id);
  if (isInPrison(uid)) {
    return interaction.reply({
      content: '你在監獄中，無法打工！',
      ephemeral: true,
    });
  }

  const { cooldownMinutes, minPay, maxPay } = getGame('work');
  const cooldownMs = (cooldownMinutes || 30) * 60 * 1000;
  const now = Date.now();
  const last = getLastWorkTime(uid);
  const remaining = cooldownMs - (now - last);
  if (remaining > 0) {
    const mins = Math.ceil(remaining / 60000);
    return interaction.reply({
      content: `剛下班就急著上班？**${mins} 分鐘**後再來打工。`,
      ephemeral: true,
    });
  }

  const pay = Math.floor(Math.random() * (Math.max(maxPay - minPay, 0) + 1)) + (minPay || 500);
  const job = JOBS[Math.floor(Math.random() * JOBS.length)];

  const newBalance = addBalance(uid, pay);
  setLastWorkTime(uid);

  return interaction.reply({
    content:
      `**白天公司當牛馬，晚上礦場當開司**\n\n` +
      `你完成了「**${job.name}**」，${job.desc}。\n` +
      `獲得 ${formatMoney(pay)} | 餘額：${formatMoney(newBalance)}\n` +
      `（${cooldownMinutes || 30} 分鐘後可再次打工）`,
  });
}
