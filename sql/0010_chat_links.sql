ALTER TABLE chat_messages ADD COLUMN ball_seq bigint;
ALTER TABLE chat_messages ADD COLUMN reply_id bigint;
ALTER TABLE chat_messages ADD COLUMN reaction text CHECK(reaction IN ('Applause','Wow','Great play'));
ALTER TABLE chat_messages ADD FOREIGN KEY(match_id,ball_seq) REFERENCES balls;
ALTER TABLE chat_messages ADD UNIQUE(match_id,id);
ALTER TABLE chat_messages ADD FOREIGN KEY(match_id,reply_id) REFERENCES chat_messages(match_id,id);
ALTER TABLE chat_messages ADD CHECK(reaction IS NULL OR (body=reaction AND reply_id IS NOT NULL));
CREATE INDEX chat_author_time ON chat_messages(author,sent_at DESC);