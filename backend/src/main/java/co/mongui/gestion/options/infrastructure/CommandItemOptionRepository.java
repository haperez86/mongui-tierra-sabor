package co.mongui.gestion.options.infrastructure;

import java.util.Collection;
import java.util.List;

import org.springframework.data.jpa.repository.JpaRepository;

import co.mongui.gestion.options.domain.CommandItemOption;

public interface CommandItemOptionRepository extends JpaRepository<CommandItemOption, Long> {

    List<CommandItemOption> findByCommandItemIdInOrderByIdAsc(Collection<Long> commandItemIds);
}
