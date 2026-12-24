CREATE TABLE IF NOT EXISTS user_profiles (
  user_id VARCHAR(64) PRIMARY KEY COMMENT '资料所属用户，对应 users.id',
  nickname VARCHAR(30) COMMENT '自定义昵称，空值表示未填写',
  avatar MEDIUMTEXT COMMENT 'JPEG 头像的数据地址，空值使用默认队徽',
  arsenal_since DATE COMMENT '开始关注阿森纳的日期，空值表示未填写',
  age TINYINT UNSIGNED COMMENT '用户填写的年龄，单位为岁',
  gender VARCHAR(10) COMMENT '自选性别：female、male 或 other，空值表示未填写',
  favorite_player VARCHAR(80) COMMENT '最喜欢的球员姓名，空值表示未填写'
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO meta (meta_key, meta_value) VALUES ('schema_version', '2')
ON DUPLICATE KEY UPDATE meta_value=IF(CAST(meta_value AS UNSIGNED) < 2, '2', meta_value);
