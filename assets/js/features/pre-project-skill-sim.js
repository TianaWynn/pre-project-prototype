/* 按品线推荐 Skill 的配置快照模拟输出；页面接入后端时可替换此函数。 */
(function () {
  const config = window.productLineSkillData;
  const records = config && Array.isArray(config.records) ? config.records : [];
  const byId = new Map(records.map(record => [record.id, record]));
  const byCode = new Map(records.map(record => [record.code, record]));
  const required = ['id', 'code', 'name', 'parent_id', 'level', 'is_leaf', 'active', 'remark'];
  const valid = Boolean(config && config.metadata && config.metadata.config_version && Array.isArray(config.records) &&
    records.every(record => required.every(key => Object.prototype.hasOwnProperty.call(record, key)) &&
      (record.parent_id == null || byId.has(record.parent_id))));
  const version = valid ? config.metadata.config_version : null;
  const normalize = value => String(value || '').trim().replace(/[\s\p{P}\p{S}]+/gu, '');
  const eligible = record => record && record.active === 1 && record.is_leaf === 1 &&
    (record.parent_id == null || byId.get(record.parent_id)?.active === 1);

  function output(status, projectName, recommendations, manualReviewReason) {
    return {status, project_name: projectName,
      config_version: status === 'INVALID_INPUT' || status === 'CONFIG_ERROR' ? null : version,
      recommendations, manual_review_reason: manualReviewReason};
  }
  function candidate(code, level, displayReason, detailReason) {
    const record = byCode.get(code);
    if (!eligible(record)) return null;
    const parent = record.parent_id == null ? null : byId.get(record.parent_id);
    return {id: record.id, line_code: record.code, line_name: record.name,
      parent_code: parent?.code || null, parent_name: parent?.name || null,
      line_path: record.line_path, match_level: level,
      display_reason: displayReason, reason: detailReason};
  }
  function success(projectName, code, displayReason, detailReason) {
    const item = candidate(code, 'HIGH', displayReason, detailReason);
    return item ? output('SUCCESS', projectName, [item], null) : output('CONFIG_ERROR', projectName, [], '品线配置附件缺失或无法读取，请检查配置。');
  }
  function review(projectName, rows, reason) {
    const items = rows.map(row => candidate(row[0], 'MEDIUM', row[1], row[2])).filter(Boolean).slice(0, 3);
    return items.length ? output('NEED_MANUAL_REVIEW', projectName, items, reason) :
      output('CONFIG_ERROR', projectName, [], '品线配置附件缺失或无法读取，请检查配置。');
  }

  function recommend(projectName) {
    const name = String(projectName || '').trim();
    if (!name) return output('INVALID_INPUT', '', [], '缺少有效的项目名称。');
    if (!valid) return output('CONFIG_ERROR', name, [], '品线配置附件缺失或无法读取，请检查配置。');
    const key = normalize(name);

    if (/^仿真绿植(盆栽|摆件)?$/.test(key)) {
      return success(name, 'XS-3624C05', '备注明确将仿真绿植归入家居装饰类。',
        '最末级品线“家居家纺>绿植装饰”备注明确包含“仿真绿植、装饰花叶”，并说明装饰类绿植归此品线；“庭院草坪园艺>绿植”当前已停用，不参与推荐。');
    }
    // 名称同时指向使用场景和商品类型，配置中三条品线均无备注，不能确定唯一归属。
    if (key.includes('露营') && key.includes('桌') && key.includes('椅')) {
      return review(name, [
        ['XS-C2B7B3B', '名称体现露营场景，但配置未说明桌椅组合的具体归属。', '项目名称包含露营；户外家具下的露营系列无自身备注，父级也无备注，无法排除桌子类和椅子类。'],
        ['XS-057D9C1', '名称包含桌类产品，但同时包含椅类，需确认主商品。', '项目名称包含桌；户外家具下的桌子类无自身备注，父级也无备注，无法确定桌椅组合应归此品线。'],
        ['XS-C3B21E8', '名称包含椅类产品，但同时包含桌类，需确认主商品。', '项目名称包含椅；户外家具下的椅子类无自身备注，父级也无备注，无法确定桌椅组合应归此品线。']
      ], '存在多个可能的品线，请人工确认。');
    }
    if (/^(草坪修剪机|割草机|庭院割草机)$/.test(key)) {
      return success(name, 'XS-CC61B17', '备注明确涵盖草坪修剪工具及庭院养护用途。',
        '最末级品线“庭院工具”备注包含“修剪草坪、吹扫落叶等庭院养护工具”；父级“庭院草坪园艺”备注也将庭院相关工具归此类。');
    }
    if (key === '方形种植盆') {
      return success(name, 'XS-02C85F8', '备注明确涵盖花盆等家庭园艺种植用品。',
        '最末级品线“种植”备注包含“家庭园艺种植类（花盆、种植箱、育苗等）”；父级“庭院草坪园艺”备注也覆盖家庭园艺种植。');
    }
    if (key === '拳击袋支架') {
      return success(name, 'XS-040-001', '名称表达健身运动器材用途，符合配置范围。',
        '最末级品线“健身器材”备注为“健身运动器材”；父级“运动户外休闲”备注也包含健身和体育用品。项目名称明确为拳击袋支架。');
    }
    if (key === '户外折叠躺椅') {
      return success(name, 'XS-2AFE1D6', '名称明确为户外使用的躺椅，符合父级归属边界。',
        '项目名称明确包含“户外”和“躺椅”，对应最末级品线“户外家具>躺椅”。该品线自身及父级备注为空；另一个父级“家具”的备注说明户外家具应归户外家具。');
    }
    if (/^(女士泳装|泳装|泳衣|泳裤)$/.test(key)) {
      return success(name, 'XS-046-010', '备注明确涵盖泳衣、泳裤，与名称表达的产品一致。',
        '最末级品线“泳装”备注为“泳衣、泳裤类，夏季属性”；父级“服装”备注也列有泳装。');
    }
    if (/^(宠物电动喂食器|电动宠物喂食器)$/.test(key)) {
      return success(name, 'XS-6280624', '名称明确为宠物使用的电器，符合配置中的归属规则。',
        '最末级品线“宠物电器”备注为“带电且与宠物/家禽相关的电器”；父级“宠物用品”备注规定专门给宠物使用的产品优先归此类。停用的“电器>宠物电器”不参与推荐。');
    }
    if (key === '宠物自动喂食器') {
      return review(name, [
        ['XS-6280624', '若产品需要通电，配置中的宠物电器规则适用。', '宠物用品>宠物电器的备注规定“带电且与宠物/家禽相关”；项目名称有“自动”，但没有明确是否通电。'],
        ['XS-050-001', '若产品无需通电，可参考宠物用品的其他品线。', '宠物用品>宠物用品其他的备注涵盖宠物能用到的其他产品；项目名称没有明确通电方式，不能排除此候选。']
      ], '项目名称未明确是否通电，暂无法确定唯一归属，请人工确认。');
    }
    if (key === '收纳柜') {
      return review(name, [
        ['XS-044-003', '配置包含多种柜类，但名称未说明材质和使用方式。', '家具>柜子的备注列有斗柜、抽柜等；收纳柜可能属于柜类，但项目名称没有说明材质或形态，无法排除其他收纳品线。'],
        ['XS-045-009', '配置涵盖家用轻质收纳，名称尚未说明材质。', '家居家纺>收纳用品的备注规定家用轻质收纳用品归此；项目名称没有说明是否为轻质或家纺材质。'],
        ['XS-041-007', '配置涵盖偏小的收纳产品，名称尚未说明用途。', '五金>收纳五金的备注规定家里不常用或偏小的收纳归此；项目名称没有说明尺寸和使用场景。']
      ], '收纳品线按材质和用途区分，项目名称信息不足，请人工确认。');
    }

    // 对其他输入只做明确的末级名称匹配；无法核实的语义不猜测。
    const matches = records.filter(record => eligible(record) && normalize(record.name) === key);
    if (matches.length === 1) {
      const record = matches[0];
      const parent = record.parent_id == null ? null : byId.get(record.parent_id);
      if (record.remark || parent?.remark) {
        return success(name, record.code, '项目名称与该品线名称一致，请结合配置备注确认。',
          '项目名称与最末级品线“' + record.name + '”完全一致。自身备注：' + (record.remark || '无') + '；父级备注：' + (parent?.remark || '无') + '。');
      }
      return review(name, [[record.code, '名称与该品线一致，但配置暂无备注可确认边界。',
        '项目名称与最末级品线“' + record.name + '”完全一致，但自身及父级备注均为空，仍需人工确认。']],
      '名称虽与品线一致，但配置缺少归属说明，请人工确认。');
    }
    if (matches.length > 1) {
      return review(name, matches.slice(0, 3).map(record => [record.code,
        '存在同名末级品线，需要结合完整路径确认归属。',
        '最末级品线“' + record.line_path + '”与项目名称相同，但配置中还存在同名候选。']),
      '存在同名品线，项目名称不足以区分，请人工确认。');
    }
    return output('NO_MATCH', name, [], '当前没有找到可靠匹配的启用最末级品线，可手动选择。');
  }

  window.productLineSkillSimulation = {recommend, valid, configVersion: version};
})();
