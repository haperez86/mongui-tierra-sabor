package co.mongui.gestion.payments.infrastructure;

import java.util.Optional;

import org.springframework.data.jpa.repository.JpaRepository;

import co.mongui.gestion.payments.domain.Payment;

public interface PaymentRepository extends JpaRepository<Payment, Long> {

    Optional<Payment> findByAccountId(Long accountId);
}
