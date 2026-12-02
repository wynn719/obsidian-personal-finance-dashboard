export interface TranslationStrings {
  // Dashboard
  "dashboard.title": string;
  "dashboard.btn.addSnapshot": string;
  "dashboard.btn.addCashFlow": string;
  "dashboard.btn.addDividend": string;
  "dashboard.btn.editHoldings": string;
  "dashboard.btn.hideNumbers": string;
  "dashboard.btn.showNumbers": string;

  // Mobile floating action button
  "fab.label": string;
  "fab.open": string;
  "fab.close": string;

  // Page tabs
  "tab.home": string;
  "tab.workbench": string;
  "tab.assets": string;
  "tab.navigation": string;

  // Statistics period (whole assets tab)
  "period.label": string;
  "period.month": string;
  "period.quarter": string;
  "period.ytd": string;
  "period.last6": string;
  "period.custom": string;
  "period.monthPicker": string;
  "period.quarterPicker": string;
  "period.yearPicker": string;
  "period.from": string;
  "period.to": string;
  "period.snapshotAt": string;
  "period.noSnapshot": string;
  "period.ordered": string;

  // Form page
  "form.back": string;

  // Metric cards
  "metrics.totalAssets": string;
  "metrics.momChange": string;
  "metrics.monthlyIncome": string;
  "metrics.monthlyExpense": string;
  "metrics.monthlySurplus": string;
  "metrics.yearlyDividends": string;
  "metrics.unit": string;
  "metrics.periodIncome": string;
  "metrics.periodExpense": string;
  "metrics.periodSurplus": string;
  "metrics.periodDividends": string;

  // Asset allocation
  "allocation.title": string;
  "allocation.empty": string;
  "allocation.asOf": string;
  "allocation.col.category": string;
  "allocation.col.amount": string;
  "allocation.col.currentPercent": string;
  "allocation.col.targetPercent": string;
  "allocation.col.deviation": string;
  "allocation.col.rebalance": string;
  "allocation.rebalance.buy": string;
  "allocation.rebalance.sell": string;
  "allocation.rebalance.hold": string;
  "allocation.total": string;

  // Charts
  "chart.assetDistribution": string;
  "chart.monthlyIncomeVsExpense": string;
  "chart.noData": string;
  "chart.income": string;
  "chart.expense": string;
  "chart.netCashFlow": string;
  "chart.monthlyTotalAssets": string;

  // Monthly overview
  "overview.title": string;
  "overview.empty": string;
  "overview.col.month": string;
  "overview.col.salary": string;
  "overview.col.otherIncome": string;
  "overview.col.totalAssets": string;
  "overview.col.momPercent": string;
  "overview.col.investReturn": string;
  "overview.col.note": string;
  "overview.col.actions": string;
  "overview.deleteConfirm": string;

  // Dividend summary
  "dividend.title": string;
  "dividend.empty": string;
  "dividend.col.stock": string;
  "dividend.col.amounts": string;
  "dividend.col.total": string;
  "dividend.grandTotal": string;

  // Cash flow records
  "cashFlow.title": string;
  "cashFlow.empty": string;
  "cashFlow.col.date": string;
  "cashFlow.col.type": string;
  "cashFlow.col.category": string;
  "cashFlow.col.amount": string;
  "cashFlow.col.note": string;
  "cashFlow.col.actions": string;
  "cashFlow.filter.all": string;
  "cashFlow.filter.income": string;
  "cashFlow.filter.expense": string;
  "cashFlow.type.income": string;
  "cashFlow.type.expense": string;
  "cashFlow.deleteConfirm": string;
  "cashFlow.showingRecords": string;
  "cashFlow.excludesRecurring": string;

  // Recurring expenses (rules expanded into charges)
  "recurring.title": string;
  "recurring.empty": string;
  "recurring.add": string;
  "recurring.meta.count": string;
  "recurring.meta.included": string;
  "recurring.periodTotal": string;
  "recurring.col.name": string;
  "recurring.col.category": string;
  "recurring.col.frequency": string;
  "recurring.col.amount": string;
  "recurring.col.count": string;
  "recurring.col.total": string;
  "recurring.col.next": string;
  "recurring.col.status": string;
  "recurring.col.actions": string;
  "recurring.frequency.weekly": string;
  "recurring.frequency.monthly": string;
  "recurring.status.active": string;
  "recurring.status.upcoming": string;
  "recurring.status.ended": string;
  "recurring.never": string;
  "recurring.countUnit": string;
  "recurring.deleteConfirm": string;

  // Asset snapshot modal
  "modal.snapshot.titleAdd": string;
  "modal.snapshot.titleEdit": string;
  "modal.snapshot.month": string;
  "modal.snapshot.monthDesc": string;
  "modal.snapshot.monthPlaceholder": string;
  "modal.snapshot.categories": string;
  "modal.snapshot.categoryDesc": string;
  "modal.snapshot.detailsPlaceholder": string;
  "modal.snapshot.note": string;
  "modal.snapshot.noteDesc": string;
  "modal.snapshot.notePlaceholder": string;
  "modal.snapshot.save": string;
  "modal.snapshot.invalidMonth": string;
  "modal.snapshot.invalidAmount": string;
  "modal.snapshot.overwriteConfirm": string;
  "modal.snapshot.saved": string;

  // Cash flow modal
  "modal.cashFlow.titleAdd": string;
  "modal.cashFlow.titleEdit": string;
  "modal.cashFlow.type": string;
  "modal.cashFlow.typeIncome": string;
  "modal.cashFlow.typeExpense": string;
  "modal.cashFlow.date": string;
  "modal.cashFlow.amount": string;
  "modal.cashFlow.amountPlaceholder": string;
  "modal.cashFlow.category": string;
  "modal.cashFlow.categorySelect": string;
  "modal.cashFlow.note": string;
  "modal.cashFlow.notePlaceholder": string;
  "modal.cashFlow.save": string;
  "modal.cashFlow.invalidDate": string;
  "modal.cashFlow.invalidAmount": string;
  "modal.cashFlow.invalidCategory": string;
  "modal.cashFlow.savedIncome": string;
  "modal.cashFlow.savedExpense": string;

  // Recurring expense modal
  "modal.recurring.titleAdd": string;
  "modal.recurring.titleEdit": string;
  "modal.recurring.name": string;
  "modal.recurring.namePlaceholder": string;
  "modal.recurring.amount": string;
  "modal.recurring.amountPlaceholder": string;
  "modal.recurring.category": string;
  "modal.recurring.categorySelect": string;
  "modal.recurring.frequency": string;
  "modal.recurring.frequencyWeekly": string;
  "modal.recurring.frequencyMonthly": string;
  "modal.recurring.startDate": string;
  "modal.recurring.startDateHint": string;
  "modal.recurring.endDate": string;
  "modal.recurring.endDateHint": string;
  "modal.recurring.note": string;
  "modal.recurring.notePlaceholder": string;
  "modal.recurring.save": string;
  "modal.recurring.invalidName": string;
  "modal.recurring.invalidAmount": string;
  "modal.recurring.invalidCategory": string;
  "modal.recurring.invalidStartDate": string;
  "modal.recurring.invalidEndDate": string;
  "modal.recurring.saved": string;

  // Dividend modal
  "modal.dividend.titleAdd": string;
  "modal.dividend.titleEdit": string;
  "modal.dividend.date": string;
  "modal.dividend.stockName": string;
  "modal.dividend.stockNameDesc": string;
  "modal.dividend.stockNamePlaceholder": string;
  "modal.dividend.amount": string;
  "modal.dividend.amountPlaceholder": string;
  "modal.dividend.note": string;
  "modal.dividend.notePlaceholder": string;
  "modal.dividend.save": string;
  "modal.dividend.invalidDate": string;
  "modal.dividend.invalidStockName": string;
  "modal.dividend.invalidAmount": string;
  "modal.dividend.saved": string;

  // Holdings module (stock allocation, embedded in dashboard)
  "holdings.totalValue": string;
  "holdings.holdingCount": string;
  "holdings.chartTitle": string;
  "holdings.current": string;
  "holdings.tableTitle": string;
  "holdings.col.name": string;
  "holdings.col.amount": string;
  "holdings.col.share": string;
  "holdings.col.actions": string;
  "holdings.empty": string;
  "holdings.deleteConfirm": string;
  "holdings.btn.addHolding": string;
  "holdings.btn.refreshQuotes": string;
  "holdings.col.price": string;
  "holdings.col.change": string;
  "holdings.col.shares": string;
  "holdings.quoteUpdated": string;
  "holdings.quoteUpdatedAt": string;
  "holdings.quoteFailed": string;
  "holdings.currency": string;

  // Holdings tracker (workbench card)
  "holdingTracker.title": string;
  "holdingTracker.col.name": string;
  "holdingTracker.col.price": string;
  "holdingTracker.col.cost": string;
  "holdingTracker.col.return": string;
  "holdingTracker.sortNote": string;
  "holdingTracker.missingCostNote": string;
  "holdingTracker.empty": string;
  "holdingTracker.recovered": string;
  "holdingTracker.recoveredTitle": string;
  "holdingTracker.market.CN": string;
  "holdingTracker.market.HK": string;
  "holdingTracker.market.US": string;

  // Holding modal
  "modal.holding.titleAdd": string;
  "modal.holding.titleEdit": string;
  "modal.holding.name": string;
  "modal.holding.namePlaceholder": string;
  "modal.holding.symbol": string;
  "modal.holding.symbolPlaceholder": string;
  "modal.holding.symbolHint": string;
  "modal.holding.checking": string;
  "modal.holding.currency": string;
  "modal.holding.nameAutoHint": string;
  "modal.holding.shares": string;
  "modal.holding.sharesPlaceholder": string;
  "modal.holding.costPrice": string;
  "modal.holding.costPricePlaceholder": string;
  "modal.holding.costPriceHint": string;
  "modal.holding.save": string;
  "modal.holding.invalidSymbol": string;
  "modal.holding.invalidShares": string;
  "modal.holding.symbolNotFound": string;
  "modal.holding.invalidCostPrice": string;
  "modal.holding.saved": string;

  // Holdings manage modal
  "modal.holdingsManage.title": string;

  // Market signals: index MA250 signal / TTM dividend yields / ETF premiums
  "signal.title": string;
  "signal.col.close": string;
  "signal.col.ma250": string;
  "signal.col.deviation": string;
  "signal.col.vsMa": string;
  "signal.zone.buy": string;
  "signal.zone.hold": string;
  "signal.zone.sell": string;
  "signal.zone.overheat": string;
  "signal.advice.buy": string;
  "signal.advice.hold": string;
  "signal.advice.sell": string;
  "signal.advice.overheat": string;
  "signal.empty": string;
  "signal.btn.refresh": string;
  "signal.live": string;
  "signal.liveHint": string;

  "dividendYield.title": string;
  "dividendYield.col.name": string;
  "dividendYield.col.ttm": string;
  "dividendYield.col.price": string;
  "dividendYield.col.targetPrice": string;
  "dividendYield.col.yield": string;
  "dividendYield.pending": string;
  "dividendYield.sortNote": string;
  "dividendYield.empty": string;
  "dividendYield.btn.refresh": string;

  "etfPremium.title": string;
  "etfPremium.col.code": string;
  "etfPremium.col.name": string;
  "etfPremium.col.price": string;
  "etfPremium.col.premium": string;
  "etfPremium.col.fee": string;
  "etfPremium.col.scale": string;
  "etfPremium.filter.low": string;
  "etfPremium.filter.all": string;
  "etfPremium.empty": string;
  "etfPremium.noneLow.title": string;
  "etfPremium.noneLow.body": string;
  "etfPremium.noneLow.lowest": string;
  "etfPremium.btn.refresh": string;

  "market.updatedAt": string;
  "market.count": string;
  "market.refreshFailed": string;
  "market.partialFailed": string;

  // A-share two-market / Hang Seng TECH turnover monitor
  "marketTurnover.title": string;
  "marketTurnover.label.aShare": string;
  "marketTurnover.label.hsTech": string;
  "marketTurnover.compare.sameTime": string;
  "marketTurnover.compare.fullDay": string;
  "marketTurnover.compareHint": string;
  "marketTurnover.compareUnavailable": string;
  "marketTurnover.live": string;
  "marketTurnover.liveHint": string;
  "marketTurnover.closed": string;
  "marketTurnover.closedHint": string;
  "marketTurnover.empty": string;
  "marketTurnover.btn.refresh": string;
  "marketTurnover.weekTrend": string;
  "marketTurnover.weekEmpty": string;
  "marketTurnover.hsTechHint": string;

  // Accumulation (position tracker)
  "acc.title": string;
  "acc.btn.all": string;
  "acc.btn.new": string;
  "acc.btn.back": string;
  "acc.empty": string;
  "acc.empty.text": string;
  "acc.card.invested": string;
  "acc.card.next": string;
  "acc.card.done": string;
  "acc.card.pnl": string;
  "acc.warning.broken": string;
  "acc.warning.incomplete": string;
  "acc.warning.overBudget": string;
  "acc.warning.overInvested": string;
  "acc.warning.unallocated": string;
  "acc.warning.parse": string;

  "acc.list.title": string;
  "acc.list.empty": string;
  "acc.list.col.name": string;
  "acc.list.col.market": string;
  "acc.list.col.assetType": string;
  "acc.list.col.price": string;
  "acc.list.col.avgCost": string;
  "acc.list.col.invested": string;
  "acc.list.col.remaining": string;
  "acc.list.col.pnl": string;
  "acc.list.col.progress": string;
  "acc.list.col.next": string;
  "acc.list.col.status": string;
  "acc.list.col.actions": string;
  "acc.list.total": string;
  "acc.filter.market": string;
  "acc.filter.assetType": string;
  "acc.filter.status": string;
  "acc.filter.all": string;
  "acc.sort.label": string;
  "acc.sort.pnl": string;
  "acc.sort.usage": string;
  "acc.sort.updatedAt": string;
  "acc.sort.nextTrigger": string;

  "acc.plan.status.pending": string;
  "acc.plan.status.active": string;
  "acc.plan.status.completed": string;
  "acc.plan.status.archived": string;
  "acc.stage.status.pending": string;
  "acc.stage.status.triggered": string;
  "acc.stage.status.partial": string;
  "acc.stage.status.completed": string;
  "acc.stage.status.skipped": string;
  "acc.stage.status.voided": string;
  "acc.stage.kind.first": string;
  "acc.stage.kind.left": string;
  "acc.stage.kind.right": string;
  "acc.stage.mode.drop": string;
  "acc.stage.mode.target": string;
  "acc.stage.col.trigger": string;
  "acc.stage.col.planned": string;
  "acc.stage.col.actual": string;
  "acc.stage.col.status": string;
  "acc.stage.col.tradeDate": string;
  "acc.stage.col.reached": string;
  "acc.stage.reached.yes": string;
  "acc.stage.reached.no": string;

  "acc.market.CN": string;
  "acc.market.HK": string;
  "acc.market.US": string;
  "acc.market.OTHER": string;
  "acc.assetType.stock": string;
  "acc.assetType.etf": string;
  "acc.assetType.fund": string;
  "acc.assetType.bond": string;
  "acc.assetType.other": string;

  "acc.form.titleCreate": string;
  "acc.form.titleEdit": string;
  "acc.form.section.basic": string;
  "acc.form.section.budget": string;
  "acc.form.section.strategy": string;
  "acc.form.section.text": string;
  "acc.form.name": string;
  "acc.form.namePlaceholder": string;
  "acc.form.symbol": string;
  "acc.form.symbolPlaceholder": string;
  "acc.form.symbolHint": string;
  "acc.form.symbolLooking": string;
  "acc.form.market": string;
  "acc.form.assetType": string;
  "acc.form.currency": string;
  "acc.form.createdAt": string;
  "acc.form.totalBudget": string;
  "acc.form.refPrice": string;
  "acc.form.currentPrice": string;
  "acc.form.reserveRatio": string;
  "acc.form.triggerMode": string;
  "acc.form.amountMode": string;
  "acc.form.amountMode.fixed": string;
  "acc.form.amountMode.ladder": string;
  "acc.form.amountMode.custom": string;
  "acc.form.requireConfirm": string;
  "acc.form.logic": string;
  "acc.form.review": string;
  "acc.form.stage.add": string;
  "acc.form.stage.remove": string;
  "acc.form.stage.label": string;
  "acc.form.stage.kind": string;
  "acc.form.stage.drop": string;
  "acc.form.stage.target": string;
  "acc.form.stage.planned": string;
  "acc.form.template": string;
  "acc.form.templatePreset": string;
  "acc.form.templateOverwrite": string;
  "acc.form.premiumWarn": string;
  "acc.template.dividend": string;
  "acc.template.broad": string;
  "acc.template.hint.dividend": string;
  "acc.template.hint.broad": string;
  "acc.form.reserved": string;
  "acc.form.deployable": string;
  "acc.form.allocated": string;
  "acc.form.unallocated": string;
  "acc.form.stageRatio": string;
  "acc.form.overBudgetConfirm": string;
  "acc.form.err.name": string;
  "acc.form.err.symbol": string;
  "acc.form.err.budget": string;
  "acc.form.err.refPrice": string;
  "acc.form.err.stageAmount": string;
  "acc.form.err.stageEmpty": string;
  "acc.form.saved": string;
  "acc.form.save": string;
  "acc.form.cancel": string;

  "acc.detail.metric.totalBudget": string;
  "acc.detail.metric.invested": string;
  "acc.detail.metric.remaining": string;
  "acc.detail.metric.usage": string;
  "acc.detail.metric.shares": string;
  "acc.detail.metric.avgCost": string;
  "acc.detail.metric.price": string;
  "acc.detail.metric.marketValue": string;
  "acc.detail.metric.pnl": string;
  "acc.detail.metric.pnlRate": string;
  "acc.detail.next.title": string;
  "acc.detail.next.stage": string;
  "acc.detail.next.trigger": string;
  "acc.detail.next.distance": string;
  "acc.detail.next.planned": string;
  "acc.detail.next.remaining": string;
  "acc.detail.next.reached": string;
  "acc.detail.next.confirmHint": string;
  "acc.detail.next.btn.trade": string;
  "acc.detail.next.btn.skip": string;
  "acc.detail.next.btn.confirm": string;
  "acc.detail.next.waitingLeft": string;
  "acc.detail.next.below": string;
  "acc.detail.next.above": string;
  "acc.detail.maxLoss": string;
  "acc.detail.maxGain": string;
  "acc.detail.next.none": string;
  "acc.detail.premiumHigh": string;
  "acc.detail.premiumNormal": string;
  "acc.detail.premiumUpdated": string;
  "acc.detail.stages": string;
  "acc.detail.compare": string;
  "acc.detail.trades": string;
  "acc.detail.adjustments": string;
  "acc.detail.logic": string;
  "acc.detail.review": string;
  "acc.detail.price.title": string;
  "acc.detail.price.date": string;
  "acc.detail.price.value": string;
  "acc.detail.price.note": string;
  "acc.detail.price.save": string;
  "acc.detail.price.saved": string;
  "acc.detail.textEdit": string;
  "acc.detail.textSave": string;
  "acc.detail.textSaved": string;
  "acc.detail.overview": string;

  "acc.compare.col.stage": string;
  "acc.compare.col.planned": string;
  "acc.compare.col.actual": string;
  "acc.compare.col.deviation": string;
  "acc.compare.col.planUsage": string;
  "acc.compare.col.actualUsage": string;
  "acc.compare.total": string;
  "acc.compare.unassigned": string;

  "acc.trade.titleCreate": string;
  "acc.trade.titleEdit": string;
  "acc.trade.date": string;
  "acc.trade.stage": string;
  "acc.trade.side": string;
  "acc.trade.price": string;
  "acc.trade.qty": string;
  "acc.trade.amount": string;
  "acc.trade.fee": string;
  "acc.trade.note": string;
  "acc.trade.autoAmount": string;
  "acc.trade.deleteConfirm": string;
  "acc.trade.err.price": string;
  "acc.trade.err.qty": string;
  "acc.trade.saved": string;
  "acc.trade.side.buy": string;
  "acc.trade.side.sell": string;
  "acc.trade.premiumWarn": string;
  "acc.trade.premiumConfirm": string;

  "acc.action.archive": string;
  "acc.action.archiveConfirm": string;
  "acc.action.archived": string;
  "acc.action.delete": string;
  "acc.action.deleteConfirm": string;
  "acc.action.deleteFailed": string;
  "acc.action.skip": string;
  "acc.action.skipPrompt": string;
  "acc.action.markConfirmed": string;
  "acc.action.editPlan": string;
  "acc.action.openFile": string;
  "acc.action.addTrade": string;

  "acc.err.writeFailed": string;
  "acc.err.brokenPlan": string;
  "acc.err.saveFailed": string;

  "acc.review.title": string;
  "acc.review.empty": string;

  // Commands & Ribbon
  "command.openDashboard": string;
  "command.addSnapshot": string;
  "command.addIncomeExpense": string;
  "command.addDividend": string;
  "command.refreshData": string;
  "command.addHolding": string;
  "command.addAccumulationPlan": string;
  "command.addRecurringExpense": string;
  "ribbon.openDashboard": string;

  // Year selector
  "dashboard.yearSelector": string;

  // Settings
  "settings.title": string;
  "settings.language": string;
  "settings.languageDesc": string;
  "settings.targetAllocation": string;
  "settings.targetAllocationDesc": string;
  "settings.targetTotal": string;
  "settings.targetWarning": string;
  "settings.dataFolderPath": string;
  "settings.dataFolderPathDesc": string;
  "settings.miscDataFilePath": string;
  "settings.miscDataFilePathDesc": string;
  "settings.miscDataFilePathInvalid": string;
  "settings.accumulationFolderPath": string;
  "settings.accumulationFolderPathDesc": string;
  "settings.fxRates": string;
  "settings.fxRatesDesc": string;
  "settings.fxRate.hkd": string;
  "settings.fxRate.usd": string;
  "settings.assetCategories": string;
  "settings.categories": string;
  "settings.categoriesDesc.asset": string;
  "settings.incomeCategories": string;
  "settings.categoriesDesc.income": string;
  "settings.expenseCategories": string;
  "settings.categoriesDesc.expense": string;

  // Check-in heatmap (workbench)
  "checkin.title": string;
  "checkin.status.done": string;
  "checkin.status.none": string;
  "checkin.streak": string;
  "checkin.legend.less": string;
  "checkin.legend.more": string;
  "checkin.today": string;
  "checkin.empty": string;
  "checkin.manage": string;
  "checkin.manage.done": string;
  "checkin.manage.note": string;
  "checkin.manage.placeholder": string;
  "checkin.manage.add": string;
  "checkin.manage.remove": string;
  "checkin.dayLabel": string;
  "checkin.dayEvents": string;
  "checkin.dayEmpty": string;
  "checkin.dayFuture": string;
  "checkin.rangeSummary": string;
  "checkin.adhocHint": string;
  "checkin.listSeparator": string;

  // Common command feedback (use-cases)
  "modal.checkin.invalidName": string;
  "modal.checkin.invalidDate": string;
  "modal.checkin.invalidChars": string;
  "modal.checkin.duplicateItem": string;
  "modal.checkin.itemAdded": string;
  "modal.checkin.itemRemoved": string;
  "modal.common.saveFailed": string;
  "modal.common.deleteFailed": string;
  "modal.common.deletePartial": string;
}

/** Every valid translation key, so use-cases can return type-checked messages. */
export type TranslationKey = keyof TranslationStrings;
